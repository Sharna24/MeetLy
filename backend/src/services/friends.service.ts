import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, Repository } from 'typeorm';
import { Friendship } from '../models/friendship.entity';
import { TrustedContact } from '../models/trusted-contact.entity';
import { User } from '../models/user.entity';
import { BlocksService } from './blocks.service';

// The part of a user that other students may see. Never send the whole User row.
export interface PersonView {
  id: string;
  name: string | null;
  email: string;
  department: string | null;
  avatarUrl: string | null;
  role: string;
  // True while this person has Ghost Mode on (they appear offline).
  ghostMode: boolean;
}

export type Relation = 'none' | 'friends' | 'request_sent' | 'request_received';

export const toPerson = (u: User): PersonView => ({
  id: u.id,
  name: u.name,
  email: u.email,
  department: u.department,
  avatarUrl: u.avatarUrl,
  role: u.role,
  ghostMode: u.ghostMode === true,
});

@Injectable()
export class FriendsService {
  constructor(
    @InjectRepository(Friendship) private readonly links: Repository<Friendship>,
    @InjectRepository(TrustedContact) private readonly trusted: Repository<TrustedContact>,
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly blocks: BlocksService,
  ) {}

  // Everything the Friends page needs in one call.
  async overview(me: string) {
    const rows = await this.links.find({
      where: [{ requesterId: me }, { addresseeId: me }],
      relations: { requester: true, addressee: true },
      order: { createdAt: 'DESC' },
    });
    // Blocking only HIDES the friendship (in both directions). The row stays in the database,
    // so unblocking brings the friendship back without a new request.
    const hidden = new Set(await this.blocks.hiddenPeerIds(me));
    const friends: { friendshipId: string; since: Date | null; user: PersonView }[] = [];
    const incoming: { id: string; createdAt: Date; user: PersonView }[] = [];
    const outgoing: { id: string; createdAt: Date; user: PersonView }[] = [];
    for (const r of rows) {
      const iAmRequester = r.requesterId === me;
      const otherUser = iAmRequester ? r.addressee : r.requester;
      if (hidden.has(otherUser.id)) continue;
      const other = toPerson(otherUser);
      if (r.status === 'accepted') friends.push({ friendshipId: r.id, since: r.acceptedAt, user: other });
      else if (iAmRequester) outgoing.push({ id: r.id, createdAt: r.createdAt, user: other });
      else incoming.push({ id: r.id, createdAt: r.createdAt, user: other });
    }
    friends.sort((a, b) => (a.user.name ?? a.user.email).localeCompare(b.user.name ?? b.user.email));
    return { friends, incoming, outgoing };
  }

  // Find people by name or email, and say how each one is related to me.
  async search(me: string, q: string) {
    // % and _ are wildcards in SQL LIKE. Escape them so the student's text is searched literally.
    const like = `%${q.trim().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const found = await this.users
      .createQueryBuilder('u')
      .where('u.id != :me', { me })
      .andWhere('u.isVerified = true')
      .andWhere(new Brackets((w) => w.where('u.name ILIKE :like', { like }).orWhere('u.email ILIKE :like', { like })))
      .orderBy('u.name', 'ASC')
      .limit(10)
      .getMany();
    // People on either side of a block never appear in search results.
    const hidden = new Set(await this.blocks.hiddenPeerIds(me));
    const visible = found.filter((u) => !hidden.has(u.id));
    if (visible.length === 0) return { people: [] };

    const ids = visible.map((u) => u.id);
    const links = await this.links
      .createQueryBuilder('f')
      .where(
        new Brackets((w) =>
          w.where('f.requesterId = :me AND f.addresseeId IN (:...ids)', { me, ids })
            .orWhere('f.addresseeId = :me AND f.requesterId IN (:...ids)', { me, ids }),
        ),
      )
      .getMany();

    return {
      people: visible.map((u) => {
        const link = links.find((l) => l.requesterId === u.id || l.addresseeId === u.id);
        let relation: Relation = 'none';
        if (link?.status === 'accepted') relation = 'friends';
        else if (link) relation = link.requesterId === me ? 'request_sent' : 'request_received';
        return { ...toPerson(u), relation, linkId: link?.id ?? null };
      }),
    };
  }

  async sendRequest(me: string, targetId: string) {
    if (targetId === me) throw new BadRequestException('You cannot add yourself as a friend');
    const target = await this.users.findOneBy({ id: targetId });
    if (!target || !target.isVerified) throw new NotFoundException('That person was not found');
    if (await this.blocks.blockedEitherWay(me, targetId)) {
      throw new ForbiddenException('You cannot send a friend request to this user');
    }

    const existing = await this.between(me, targetId);
    if (existing) {
      if (existing.status === 'accepted') throw new ConflictException('You are already friends');
      if (existing.requesterId === me) throw new ConflictException('You already sent a request to this person');
      // They already asked me, and now I ask them: that means "yes". Accept their request.
      existing.status = 'accepted';
      existing.acceptedAt = new Date();
      await this.links.save(existing);
      return { id: existing.id, status: existing.status };
    }
    const saved = await this.links.save(this.links.create({ requesterId: me, addresseeId: targetId }));
    return { id: saved.id, status: saved.status };
  }

  // Only the person who RECEIVED the request can accept it.
  async accept(me: string, id: string) {
    const link = await this.mine(me, id);
    if (link.status !== 'pending') throw new ConflictException('This request was already accepted');
    if (link.addresseeId !== me) throw new ForbiddenException('Only the person who received the request can accept it');
    if (await this.blocks.blockedEitherWay(link.requesterId, link.addresseeId)) {
      throw new ForbiddenException('You cannot accept a request from this user');
    }
    link.status = 'accepted';
    link.acceptedAt = new Date();
    await this.links.save(link);
    return { id: link.id, status: link.status };
  }

  // Decline (the receiver) or cancel (the sender): either way the request is removed.
  async removeRequest(me: string, id: string) {
    const link = await this.mine(me, id);
    if (link.status !== 'pending') throw new ConflictException('This is already a friendship. Use "Unfriend" instead');
    await this.links.delete(link.id);
  }

  async unfriend(me: string, id: string) {
    const link = await this.mine(me, id);
    if (link.status !== 'accepted') throw new ConflictException('This is a request, not a friendship. Decline or cancel it instead');
    await this.links.delete(link.id);
    await this.trusted.delete([
      { userId: link.requesterId, trustedUserId: link.addresseeId },
      { userId: link.addresseeId, trustedUserId: link.requesterId },
    ]);
    // R4: an ex-friend leaves each other's "selected friends" list, so becoming friends again
    // does not silently bring back access to a routine.
    for (const [owner, other] of [[link.requesterId, link.addresseeId], [link.addresseeId, link.requesterId]]) {
      const user = await this.users.findOne({ where: { id: owner }, select: { id: true, routineSharedWith: true } });
      if (user?.routineSharedWith?.includes(other)) {
        await this.users.update(owner, { routineSharedWith: user.routineSharedWith.filter((id) => id !== other) });
      }
    }
  }

  // Used by other features (pokes, chat...): are these two people friends?
  // A block on either side makes them "not friends" for every feature (chat, pokes,
  // availability/free time, routine visibility, feed) while keeping the friendship row.
  async areFriends(a: string, b: string) {
    if (await this.blocks.blockedEitherWay(a, b)) return false;
    const link = await this.between(a, b);
    return link?.status === 'accepted';
  }

  // Explicit block check so callers can give a clearer message than "not friends".
  areBlocked(a: string, b: string) {
    return this.blocks.blockedEitherWay(a, b);
  }

  // Ids hidden from me because of a block (in either direction).
  hiddenPeerIds(me: string) {
    return this.blocks.hiddenPeerIds(me);
  }

  // The ids of all my friends (blocked pairs excluded).
  async friendIds(me: string): Promise<string[]> {
    const rows = await this.links.find({
      where: [{ requesterId: me, status: 'accepted' }, { addresseeId: me, status: 'accepted' }],
    });
    const hidden = new Set(await this.blocks.hiddenPeerIds(me));
    return rows
      .map((r) => (r.requesterId === me ? r.addresseeId : r.requesterId))
      .filter((id) => !hidden.has(id));
  }

  // The link between two people, whichever of them sent the request.
  private between(a: string, b: string) {
    return this.links.findOne({
      where: [
        { requesterId: a, addresseeId: b },
        { requesterId: b, addresseeId: a },
      ],
    });
  }

  // A link that I am part of. Someone else's link looks like it does not exist.
  private async mine(me: string, id: string) {
    const link = await this.links.findOneBy({ id });
    if (!link || (link.requesterId !== me && link.addresseeId !== me)) throw new NotFoundException('Request not found');
    return link;
  }
}
