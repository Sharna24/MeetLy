import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UpdatePrivacyDto } from '../../models/dtos/update-privacy.dto';
import { UpdateProfileDto } from '../../models/dtos/update-profile.dto';
import { User } from '../../models/entities/user.entity';

@Injectable()
export class UsersService {
  constructor(@InjectRepository(User) private readonly users: Repository<User>) {}

  findById(id: string) {
    return this.users.findOneBy({ id });
  }

  findByEmail(email: string) {
    return this.users.findOneBy({ email });
  }

  create(data: Partial<User>) {
    return this.users.save(this.users.create(data));
  }

  async updateProfile(id: string, dto: UpdateProfileDto) {
    const patch: Partial<User> = {
      department: dto.department,
      studentId: dto.studentId ?? null,
      bio: dto.bio ?? null,
      profileComplete: true,
    };
    if (dto.officeRoom !== undefined) {
      patch.officeRoom = dto.officeRoom.trim() || null;
    }
    await this.users.update(id, patch);
    return this.findById(id);
  }

  async updatePrivacy(id: string, dto: UpdatePrivacyDto) {
    await this.users.update(id, { ghostMode: dto.ghostMode });
    return this.findById(id);
  }

  // Used by features (pokes, availability) to hide a user who is in Ghost Mode.
  async isGhostMode(id: string): Promise<boolean> {
    const user = await this.users.findOne({ where: { id }, select: ['id', 'ghostMode'] });
    return user?.ghostMode === true;
  }

  // Clears the end time once a suspension has expired; suspendedAt stays for history.
  async reactivateAfterSuspension(id: string) {
    await this.users.update(id, { status: 'active', suspendedUntil: null });
    return this.findById(id);
  }

  // Used when an email listed in ADMIN_EMAILS signs in.
  async promoteToAdmin(id: string) {
    await this.users.update(id, { role: 'admin', isVerified: true });
    return this.findById(id);
  }

  async deleteProfile(id: string) {
    const result = await this.users.delete(id);
    return result.affected === 1;
  }

  async search(meId: string, q: string) {
  // escape % and _ so users can't inject wildcards
  const escaped = q.replace(/[\\%_]/g, '\\$&');
  return this.users
    .createQueryBuilder('u')
    .select(['u.id', 'u.name', 'u.department', 'u.avatarUrl'])
    .where('u.id != :meId', { meId })
    .andWhere('u.profileComplete = true')
    .andWhere('(u.name ILIKE :q OR u.studentId ILIKE :q OR u.department ILIKE :q)', { q: `%${escaped}%` })
    .limit(20)
    .getMany();
  }
}
