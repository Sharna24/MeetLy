import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, MoreThan, Repository } from 'typeorm';
import { CAMPUS_BUILDINGS } from '../../backend/src/common/campus-buildings';
import { CheckInDto } from '../../models/dtos/check-in.dtos';
import { CheckIn } from '../../models/entities/check-in.entity';
import { LocationVisibilityService} from './visibility.service';

const buildingName = (id: string) => CAMPUS_BUILDINGS.find((b) => b.id === id)?.name ?? id;

const view = (c: CheckIn) => ({
  building: c.building,
  buildingName: buildingName(c.building),
  room: c.room,
  checkedInAt: c.createdAt,
  expiresAt: c.expiresAt,
});

@Injectable()
export class LocationService {
  constructor(
    @InjectRepository(CheckIn) private readonly repo: Repository<CheckIn>,
    private readonly visibility: LocationVisibilityService,
  ) {}

  async checkIn(userId: string, dto: CheckInDto) {
    if (await this.visibility.isGhost(userId)) {
        throw new ForbiddenException('Turn off ghost mode to share your location');
    }
    const now = new Date();
    const expiresAt = new Date(now.getTime() + dto.durationMinutes * 60_000);
    await this.repo.upsert(
      { userId, building: dto.building, room: dto.room?.trim() || null, createdAt: now, expiresAt },
      ['userId'],
    );
    return this.mine(userId);
  }

    async mine(userId: string) {
    const [c, ghost] = await Promise.all([
    this.repo.findOne({ where: { userId, expiresAt: MoreThan(new Date()) } }),
    this.visibility.isGhost(userId),
    ]);
    return { checkIn: c ? view(c) : null, hiddenByGhostMode: ghost && !!c };
}

  async stop(userId: string) {
    await this.repo.delete({ userId });
  }

  /** Active check-ins of the user's friends (for the Home screen). */
  async friends(meId: string) {
  const ownerIds = await this.visibility.visibleOwnerIds(meId); 
  if (ownerIds.length === 0) return [];

    const rows = await this.repo.find({
    where: { userId: In(ownerIds), expiresAt: MoreThan(new Date()) },
      relations: { user: true },
      order: { createdAt: 'DESC' },
    });
    return rows.map((c) => ({
      user: { id: c.user.id, name: c.user.name, avatarUrl: c.user.avatarUrl, department: c.user.department },
      ...view(c),
    }));
  }
}