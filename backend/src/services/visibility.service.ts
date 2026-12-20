import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UpdateRoutineSharingDto } from '../dtos/update-routine-sharing.dto';
import { User } from '../models/user.entity';
import { FriendsService } from './friends.service';

// How much of someone's routine a viewer may see.
//   'none'    = nothing, not even when they are free
//   'busy'    = only when they are busy or free
//   'details' = their classes too (course, section, room, faculty)
export type RoutineAccess = 'none' | 'busy' | 'details';

type SharingFields = Pick<User, 'id' | 'routineVisibility' | 'routineDetail' | 'routineSharedWith'>;

// The R4 rule as a plain function (no database), so loops over many friends need no extra
// queries and it is easy to test. The caller has already checked that the two are friends.
export function routineAccess(owner: SharingFields, viewerId: string): RoutineAccess {
  if (owner.id === viewerId) return 'details';
  if (owner.routineVisibility === 'nobody') return 'none';
  if (owner.routineVisibility === 'selected' && !(owner.routineSharedWith ?? []).includes(viewerId)) return 'none';
  return owner.routineDetail === 'details' ? 'details' : 'busy';
}

// VISIBILITY (R4): every user decides who sees their routine. Every feature that shows a
// friend's routine or free time (Home, Find a time, Pokes, a friend's routine page) asks here first.
@Injectable()
export class VisibilityService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly friends: FriendsService,
  ) {}

  // My settings, for the Routine sharing page.
  async getSettings(me: string) {
    const user = await this.users.findOneBy({ id: me });
    if (!user) throw new NotFoundException('User not found');
    const friendIds = new Set(await this.friends.friendIds(me));
    return {
      visibility: user.routineVisibility,
      detail: user.routineDetail,
      // Someone I unfriended stays in the saved list, but is never shown or used again.
      friendIds: (user.routineSharedWith ?? []).filter((id) => friendIds.has(id)),
    };
  }

  async updateSettings(me: string, dto: UpdateRoutineSharingDto) {
    if (dto.visibility === undefined && dto.detail === undefined && dto.friendIds === undefined) {
      throw new BadRequestException('Nothing to change');
    }
    const changes: Partial<Pick<User, 'routineVisibility' | 'routineDetail' | 'routineSharedWith'>> = {};
    if (dto.visibility !== undefined) changes.routineVisibility = dto.visibility;
    if (dto.detail !== undefined) changes.routineDetail = dto.detail;
    if (dto.friendIds !== undefined) {
      const mine = new Set(await this.friends.friendIds(me));
      if (!dto.friendIds.every((id) => mine.has(id))) {
        throw new BadRequestException('You can only share your routine with your friends');
      }
      changes.routineSharedWith = [...new Set(dto.friendIds)];
    }
    await this.users.update(me, changes);
    return this.getSettings(me);
  }

  // Before showing a friend's routine: how much may I see? Throws a clear error for "nothing".
  async assertRoutineAccess(viewerId: string, ownerId: string): Promise<{ owner: User; access: 'busy' | 'details' }> {
    const owner = await this.users.findOneBy({ id: ownerId });
    if (!owner || owner.status === 'blocked') throw new NotFoundException('That person was not found');
    if (ownerId !== viewerId) {
      if (!(await this.friends.areFriends(viewerId, ownerId))) {
        throw new ForbiddenException('You can only see the routines of your friends');
      }
      if (owner.ghostMode === true) {
        throw new ForbiddenException('This friend is in Ghost Mode, so their routine is hidden right now');
      }
    }
    const access = routineAccess(owner, viewerId);
    if (access === 'none') throw new ForbiddenException('This friend keeps their routine private');
    return { owner, access };
  }

  // True when this person shares nothing with the viewer (used by pokes, after the friend check).
  async hidesRoutineFrom(ownerId: string, viewerId: string): Promise<boolean> {
    const owner = await this.users.findOne({
      where: { id: ownerId },
      select: { id: true, routineVisibility: true, routineDetail: true, routineSharedWith: true },
    });
    return !owner || routineAccess(owner, viewerId) === 'none';
  }
}
