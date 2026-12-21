import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Friendship } from '../models/friendship.entity';
import { User } from '../models/user.entity';

@Injectable()
export class VisibilityService {
  constructor(
    @InjectRepository(Friendship) private readonly friendships: Repository<Friendship>,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  /** Everyone the user is friends with. Friendship only: ghost mode is NOT applied here (SOS depends on that). */
  async friendIds(userId: string): Promise<string[]> {
    const rows = await this.friendships.find({
      where: [
        { requester: { id: userId }, status: 'accepted' },
        { addressee: { id: userId }, status: 'accepted' },
      ],
      relations: { requester: true, addressee: true },
    });
    return rows.map((f) => (f.requester.id === userId ? f.addressee.id : f.requester.id));
  }

  async isGhost(userId: string): Promise<boolean> {
    return this.users.existsBy({ id: userId, ghostMode: true });
  }

  /** Friends whose location `viewerId` may see: friends who are not in ghost mode. */
  async visibleOwnerIds(viewerId: string): Promise<string[]> {
    const friends = await this.friendIds(viewerId);
    if (friends.length === 0) return [];
    const visible = await this.users.find({
      select: { id: true },
      where: { id: In(friends), ghostMode: false },
    });
    return visible.map((u) => u.id);
  }

  async canSeeLocation(viewerId: string, ownerId: string): Promise<boolean> {
    if (viewerId === ownerId) return true;
    return (await this.visibleOwnerIds(viewerId)).includes(ownerId);
  }
}