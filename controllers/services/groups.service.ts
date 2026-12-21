import { BadRequestException, ConflictException, ForbiddenException, HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { RATE_LIMIT_COUNT, RATE_LIMIT_SECONDS } from '../../backend/src/config/chat.config';
import { GROUP_PAGE_SIZE, MAX_GROUP_MEMBERS } from '../../backend/src/config/groups.config';
import { ChatGroup } from '../../models/entities/chat-group.entity';
import { ChatGroupMember } from '../../models/entities/chat-group-member.entity';
import { GroupMessage } from '../../models/entities/group-message.entity';
import { User } from '../../models/entities/user.entity';
import { FriendsService, PersonView, toPerson } from './friends.service';
import { RealtimeService } from './realtime.service';

// What a group message looks like to the browser.
export interface GroupMessageView {
  id: string;
  groupId: string;
  sender: PersonView;
  body: string;
  createdAt: Date;
}
const toGroupMessage = (m: GroupMessage): GroupMessageView => ({
  id: m.id, groupId: m.groupId, sender: toPerson(m.sender), body: m.body, createdAt: m.createdAt,
});

// GROUP CHAT (F18). Everything goes through the normal API (it checks the rules); Socket.IO only pushes:
//   group:new      a message was written (to every member)
//   group:deleted  a message was unsent
//   group:changed  the name or the people changed, or the group is gone (the browser reloads its list)
//   group:read     I opened the group on another tab (my own unread number changes)
@Injectable()
export class GroupsService {
  constructor(
    @InjectRepository(ChatGroup) private readonly groups: Repository<ChatGroup>,
    @InjectRepository(ChatGroupMember) private readonly members: Repository<ChatGroupMember>,
    @InjectRepository(GroupMessage) private readonly messages: Repository<GroupMessage>,
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly friends: FriendsService,
    private readonly realtime: RealtimeService,
  ) {}

  // ---------- the list on the left ----------

  // My groups, newest activity first, with the last message and the number of unread messages.
  async list(me: string) {
    const mine = await this.members.find({ where: { userId: me }, relations: { group: true } });
    if (mine.length === 0) return [];
    const ids = mine.map((m) => m.groupId);
    const hidden = await this.friends.hiddenPeerIds(me);

    const counts: { groupId: string; n: string }[] = await this.members.query(
      `SELECT "groupId", COUNT(*) AS n FROM chat_group_members WHERE "groupId" = ANY($1::uuid[]) GROUP BY "groupId"`,
      [ids],
    );
    const lastRows: { id: string; groupId: string; senderId: string; body: string; createdAt: Date; senderName: string | null; senderEmail: string }[] =
      await this.messages.query(
        `SELECT DISTINCT ON (gm."groupId") gm.id, gm."groupId", gm."senderId", gm.body, gm."createdAt",
                u.name AS "senderName", u.email AS "senderEmail"
           FROM group_messages gm
           JOIN chat_group_members mb ON mb."groupId" = gm."groupId" AND mb."userId" = $1
           JOIN users u ON u.id = gm."senderId"
          WHERE gm."groupId" = ANY($2::uuid[]) AND gm."createdAt" >= mb."joinedAt"
            AND u.status <> 'blocked' AND NOT (gm."senderId" = ANY($3::uuid[]))
          ORDER BY gm."groupId", gm."createdAt" DESC, gm.id DESC`,
        [me, ids, hidden],
      );
    const unreadRows = await this.unreadByGroup(me, ids, hidden);

    const countOf = new Map(counts.map((c) => [c.groupId, Number(c.n)]));
    const lastOf = new Map(lastRows.map((r) => [r.groupId, r]));
    return mine
      .map((m) => {
        const last = lastOf.get(m.groupId);
        return {
          id: m.groupId,
          name: m.group.name,
          ownerId: m.group.ownerId,
          memberCount: countOf.get(m.groupId) ?? 1,
          lastMessage: last
            ? { id: last.id, body: last.body, senderId: last.senderId, senderName: last.senderName || last.senderEmail, createdAt: last.createdAt }
            : null,
          unread: unreadRows.get(m.groupId) ?? 0,
          activityAt: last ? new Date(last.createdAt).getTime() : new Date(m.group.createdAt).getTime(),
        };
      })
      .sort((a, b) => b.activityAt - a.activityAt)
      .map(({ activityAt, ...row }) => row);
  }

  // The number on the menu badge: unread group messages (added to the one-to-one number by the browser).
  async unread(me: string) {
    const ids = (await this.members.find({ where: { userId: me }, select: ['groupId'] })).map((m) => m.groupId);
    if (ids.length === 0) return 0;
    const rows = await this.unreadByGroup(me, ids, await this.friends.hiddenPeerIds(me));
    return [...rows.values()].reduce((a, b) => a + b, 0);
  }

  private async unreadByGroup(me: string, groupIds: string[], hidden: string[]) {
    const rows: { groupId: string; n: string }[] = await this.messages.query(
      `SELECT gm."groupId", COUNT(*) AS n
         FROM group_messages gm
         JOIN chat_group_members mb ON mb."groupId" = gm."groupId" AND mb."userId" = $1
         JOIN users u ON u.id = gm."senderId"
        WHERE gm."groupId" = ANY($2::uuid[]) AND gm."senderId" <> $1 AND gm."createdAt" > mb."lastReadAt"
          AND gm."createdAt" >= mb."joinedAt" AND u.status <> 'blocked' AND NOT (gm."senderId" = ANY($3::uuid[]))
        GROUP BY gm."groupId"`,
      [me, groupIds, hidden],
    );
    return new Map(rows.map((r) => [r.groupId, Number(r.n)]));
  }

  // ---------- making and changing a group ----------

  async create(me: string, name: string, memberIds: string[]) {
    const others = [...new Set(memberIds)].filter((i) => i !== me);
    if (others.length === 0) throw new BadRequestException('Pick at least one friend');
    if (others.length + 1 > MAX_GROUP_MEMBERS) throw new BadRequestException(`A group can have at most ${MAX_GROUP_MEMBERS} people`);
    await this.assertFriends(me, others);

    const group = await this.groups.manager.transaction(async (db) => {
      const g = await db.save(db.create(ChatGroup, { name, ownerId: me }));
      await db.save([me, ...others].map((userId) => db.create(ChatGroupMember, { groupId: g.id, userId })));
      return g;
    });
    this.realtime.emitToUsers([me, ...others], 'group:changed', { groupId: group.id });
    return this.get(me, group.id);
  }

  // The group and its people (people I blocked, or who blocked me, are left out).
  async get(me: string, id: string) {
    const mine = await this.membership(me, id);
    const hidden = new Set(await this.friends.hiddenPeerIds(me));
    const rows = await this.members.find({ where: { groupId: id }, relations: { user: true }, order: { joinedAt: 'ASC', id: 'ASC' } });
    return {
      id: mine.group.id,
      name: mine.group.name,
      ownerId: mine.group.ownerId,
      iAmOwner: mine.group.ownerId === me,
      members: rows
        .filter((r) => r.userId === me || (!hidden.has(r.userId) && r.user.status !== 'blocked'))
        .map((r) => ({ ...toPerson(r.user), isOwner: r.userId === mine.group.ownerId })),
    };
  }

  async rename(me: string, id: string, name: string) {
    await this.ownerOf(me, id);
    await this.groups.update(id, { name });
    this.realtime.emitToUsers(await this.memberIds(id), 'group:changed', { groupId: id });
    return this.get(me, id);
  }

  async addMembers(me: string, id: string, userIds: string[]) {
    await this.ownerOf(me, id);
    const current = new Set(await this.memberIds(id));
    const fresh = [...new Set(userIds)].filter((u) => !current.has(u));
    if (fresh.length === 0) throw new ConflictException('Those people are already in the group');
    if (current.size + fresh.length > MAX_GROUP_MEMBERS) throw new BadRequestException(`A group can have at most ${MAX_GROUP_MEMBERS} people`);
    await this.assertFriends(me, fresh);
    await this.members.save(fresh.map((userId) => this.members.create({ groupId: id, userId })));
    this.realtime.emitToUsers([...current, ...fresh], 'group:changed', { groupId: id });
    return this.get(me, id);
  }

  // The owner removes someone. (Leaving yourself is a different action: leave().)
  async removeMember(me: string, id: string, userId: string) {
    await this.ownerOf(me, id);
    if (userId === me) throw new BadRequestException('Use "Leave group" to leave your own group');
    const row = await this.members.findOneBy({ groupId: id, userId });
    if (!row) throw new NotFoundException('That person is not in the group');
    await this.members.delete(row.id);
    this.realtime.emitToUsers([...(await this.memberIds(id)), userId], 'group:changed', { groupId: id });
    return this.get(me, id);
  }

  // I leave. If I was the owner, the person who has been in the group longest becomes the owner.
  // The last person to leave closes the group.
  async leave(me: string, id: string) {
    const mine = await this.membership(me, id);
    await this.members.delete(mine.id);
    const rest = await this.members.find({ where: { groupId: id }, order: { joinedAt: 'ASC', id: 'ASC' } });
    if (rest.length === 0) {
      await this.groups.delete(id);
    } else if (mine.group.ownerId === me) {
      await this.groups.update(id, { ownerId: rest[0].userId });
    }
    this.realtime.emitToUsers([me, ...rest.map((r) => r.userId)], 'group:changed', { groupId: id });
    return { left: true };
  }

  // The owner closes the group for everybody (the messages go with it).
  async remove(me: string, id: string) {
    await this.ownerOf(me, id);
    const ids = await this.memberIds(id);
    await this.groups.delete(id);
    this.realtime.emitToUsers(ids, 'group:changed', { groupId: id });
    return { deleted: true };
  }

  // ---------- messages ----------

  // The newest messages (oldest first). Give `before` (a message id) to load older ones.
  async thread(me: string, id: string, before?: string) {
    const mine = await this.membership(me, id);
    const hidden = await this.friends.hiddenPeerIds(me);

    const qb = this.messages
      .createQueryBuilder('m')
      .innerJoinAndSelect('m.sender', 's')
      .where('m."groupId" = :g', { g: id })
      // a new member does not see what was written before they joined
      .andWhere('m."createdAt" >= (SELECT x."joinedAt" FROM chat_group_members x WHERE x."groupId" = :g AND x."userId" = :me)', { me })
      .andWhere(`s.status <> 'blocked'`)
      .orderBy('m.createdAt', 'DESC')
      .addOrderBy('m.id', 'DESC')
      .limit(GROUP_PAGE_SIZE + 1);
    if (hidden.length > 0) qb.andWhere('m."senderId" NOT IN (:...hidden)', { hidden });
    if (before) {
      if (!(await this.messages.findOneBy({ id: before, groupId: id }))) throw new BadRequestException('That message is not in this group');
      qb.andWhere('(m."createdAt", m.id) < (SELECT c."createdAt", c.id FROM group_messages c WHERE c.id = :before)', { before });
    }

    const rows = await qb.getMany();
    return {
      group: { id: mine.group.id, name: mine.group.name, ownerId: mine.group.ownerId },
      hasMore: rows.length > GROUP_PAGE_SIZE,
      messages: rows.slice(0, GROUP_PAGE_SIZE).reverse().map(toGroupMessage),
    };
  }

  async send(me: string, id: string, body: string) {
    await this.membership(me, id);

    // Spam brake: the same limit as one-to-one chat.
    const recent = await this.messages
      .createQueryBuilder('m')
      .where('m."senderId" = :me AND m."createdAt" > now() - make_interval(secs => :s)', { me, s: RATE_LIMIT_SECONDS })
      .getCount();
    if (recent >= RATE_LIMIT_COUNT) {
      throw new HttpException('You are sending messages too fast. Please wait a few seconds.', HttpStatus.TOO_MANY_REQUESTS);
    }

    const saved = await this.messages.save(this.messages.create({ groupId: id, senderId: me, body }));
    const full = await this.messages.findOneOrFail({ where: { id: saved.id }, relations: { sender: true } });
    const view = toGroupMessage(full);
    await this.members.update({ groupId: id, userId: me }, { lastReadAt: () => 'now()' }); // my own message is not "unread" for me

    // Push to every member, except people who blocked me or whom I blocked.
    const hidden = new Set(await this.friends.hiddenPeerIds(me));
    this.realtime.emitToUsers((await this.memberIds(id)).filter((u) => u === me || !hidden.has(u)), 'group:new', view);
    return view;
  }

  // I opened the group: everything so far is read.
  async markRead(me: string, id: string) {
    await this.membership(me, id);
    await this.members.update({ groupId: id, userId: me }, { lastReadAt: () => 'now()' });
    this.realtime.emitToUsers([me], 'group:read', { groupId: id });
    return { read: true };
  }

  // Unsend: I can delete my own message, for everybody.
  async removeMessage(me: string, id: string, messageId: string) {
    await this.membership(me, id);
    const m = await this.messages.findOneBy({ id: messageId, groupId: id, senderId: me });
    if (!m) throw new NotFoundException('Message not found');
    await this.messages.delete(m.id);
    this.realtime.emitToUsers(await this.memberIds(id), 'group:deleted', { id: m.id, groupId: id });
    return { id: m.id, deleted: true };
  }

  // ---------- helpers ----------

  // A group that I am in. Someone else's group looks like it does not exist.
  private async membership(me: string, groupId: string) {
    const m = await this.members.findOne({ where: { groupId, userId: me }, relations: { group: true } });
    if (!m) throw new NotFoundException('Group not found');
    return m;
  }

  private async ownerOf(me: string, groupId: string) {
    const m = await this.membership(me, groupId);
    if (m.group.ownerId !== me) throw new ForbiddenException('Only the owner of the group can do this');
    return m;
  }

  private async memberIds(groupId: string): Promise<string[]> {
    return (await this.members.find({ where: { groupId }, select: ['userId'] })).map((m) => m.userId);
  }

  // Only my friends (not blocked) can be added.
  private async assertFriends(me: string, ids: string[]) {
    const mine = new Set(await this.friends.friendIds(me));
    const found = await this.users.find({ where: { id: In(ids) } });
    if (ids.some((i) => !mine.has(i)) || found.length !== ids.length || found.some((u) => u.status === 'blocked')) {
      throw new ForbiddenException('You can only add your friends');
    }
  }
}
