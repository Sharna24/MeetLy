import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Block } from '../../models/entities/block.entity';
import { User } from '../../models/entities/user.entity';

// The part of a blocked user shown in Settings -> Blocked users.
interface BlockedPersonView {
  id: string;
  name: string | null;
  email: string;
  department: string | null;
  avatarUrl: string | null;
  role: string;
  ghostMode: boolean;
}

const toBlockedPerson = (u: User): BlockedPersonView => ({
  id: u.id,
  name: u.name,
  email: u.email,
  department: u.department,
  avatarUrl: u.avatarUrl,
  role: u.role,
  ghostMode: u.ghostMode === true,
});

@Injectable()
export class BlocksService {
  constructor(
    @InjectRepository(Block) private readonly blocks: Repository<Block>,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  // Manually block another user. Blocking twice is harmless (idempotent).
  async block(me: string, targetId: string) {
    if (targetId === me) throw new BadRequestException('You cannot block yourself');
    const target = await this.users.findOneBy({ id: targetId });
    if (!target) throw new NotFoundException('User not found');

    const existing = await this.blocks.findOneBy({ blockerId: me, blockedId: targetId });
    if (existing) return { blocked: true, createdAt: existing.createdAt };

    const saved = await this.blocks.save(this.blocks.create({ blockerId: me, blockedId: targetId }));
    return { blocked: true, createdAt: saved.createdAt };
  }

  // Unblock: normal visibility (friendship, chat, pokes, feed) comes back immediately
  // because the friendship row was never deleted.
  async unblock(me: string, targetId: string) {
    await this.blocks.delete({ blockerId: me, blockedId: targetId });
    return { unblocked: true };
  }

  // Settings -> Blocked users: everyone I have blocked.
  async list(me: string) {
    const rows = await this.blocks.find({
      where: { blockerId: me },
      relations: { blocked: true },
      order: { createdAt: 'DESC' },
    });
    return rows
      .filter((r) => r.blocked)
      .map((r) => ({ id: r.id, createdAt: r.createdAt, user: toBlockedPerson(r.blocked) }));
  }

  // Ids hidden from me: people I blocked AND people who blocked me.
  async hiddenPeerIds(me: string): Promise<string[]> {
    const rows = await this.blocks
      .createQueryBuilder('b')
      .select(['b.blockerId', 'b.blockedId'])
      .where('b.blockerId = :me OR b.blockedId = :me', { me })
      .getMany();
    const ids = new Set<string>();
    for (const r of rows) ids.add(r.blockerId === me ? r.blockedId : r.blockerId);
    return [...ids];
  }

  // True when either person has blocked the other.
  async blockedEitherWay(a: string, b: string): Promise<boolean> {
    if (a === b) return false;
    const n = await this.blocks
      .createQueryBuilder('b')
      .where('(b.blockerId = :a AND b.blockedId = :b) OR (b.blockerId = :b AND b.blockedId = :a)', { a, b })
      .getCount();
    return n > 0;
  }

  // Did `blockerId` block `blockedId`? (used by the full report history panel)
  async hasBlocked(blockerId: string, blockedId: string): Promise<boolean> {
    return (await this.blocks.count({ where: { blockerId, blockedId } })) > 0;
  }

  // How many users blocked this person?
  countBlockedBy(blockedId: string): Promise<number> {
    return this.blocks.count({ where: { blockedId } });
  }
}
