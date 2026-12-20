import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { User } from '../models/user.entity';
import { Report } from '../models/report.entity';
import { AdminUpdateProfileDto } from '../dtos/admin-update-profile.dto';
import { AdminTasksService } from './admin-tasks.service';
import { BlockReviewsService } from './block-reviews.service';

@Injectable()
export class AdminService {
  private readonly log = new Logger('Admin');

  constructor(
    @InjectRepository(User) private usersRepo: Repository<User>,
    @InjectRepository(Report) private reportsRepo: Repository<Report>,
    private dataSource: DataSource,
    private readonly tasks: AdminTasksService,
    private readonly blockReviews: BlockReviewsService,
  ) {}

  async getDashboardData() {
    const allUsers = await this.usersRepo.find({
      order: { createdAt: 'DESC' },
    });
    const unverifiedFaculty = allUsers.filter(
      (u) => u.role === 'faculty' && !u.isVerified,
    );
    const reports = await this.reportsRepo.find({
      order: { createdAt: 'DESC' },
    });

    // Business Logic Summary Stats
    const totalReports = reports.length;
    const openReports = reports.filter(
      (r) => r.status === 'open' || r.status === 'pending',
    ).length;
    const resolvedReports = totalReports - openReports;
    const resolutionRate =
      totalReports === 0
        ? 100
        : Math.round((resolvedReports / totalReports) * 100);

    const highRiskCount = allUsers.filter(
      (u) => u.status === 'active' && u.warningCount >= 2,
    ).length;
    const blockedCount = allUsers.filter((u) => u.status === 'blocked').length;

    // Weekly Engagement Leader (MVP)
    let mvp: { id: string; name: string | null; email: string; score: number } | null = null;
    for (const u of allUsers) {
      if (u.role !== 'student') continue;
      const score =
        (u.postCount || 0) * 3 +
        (u.commentCount || 0) * 2 +
        (u.pokeCount || 0);
      if (!mvp || score > mvp.score) {
        mvp = { id: u.id, name: u.name, email: u.email, score };
      }
    }

    return {
      stats: {
        totalUsers: allUsers.length,
        totalReports,
        openReports,
        resolutionRate,
        highRiskCount,
        blockedCount,
        mvp,
      },
      unverifiedFaculty,
      allUsers,
      reports,
    };
  }

  async getProfile(userId: string) {
    const user = await this.usersRepo.findOneBy({ id: userId });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async updateProfile(userId: string, dto: AdminUpdateProfileDto) {
    const user = await this.usersRepo.findOneBy({ id: userId });
    if (!user) throw new NotFoundException('User not found');
    if (dto.name !== undefined) user.name = dto.name.trim() || null;
    if (dto.department !== undefined) user.department = dto.department.trim() || null;
    if (dto.bio !== undefined) user.bio = dto.bio.trim() || null;
    return this.usersRepo.save(user);
  }

  async verifyFaculty(userId: string) {
    const user = await this.usersRepo.findOneBy({ id: userId });
    if (!user) throw new NotFoundException('User not found');
    if (user.role !== 'faculty') {
      throw new BadRequestException('Only faculty accounts can be verified');
    }
    user.isVerified = true;
    const saved = await this.usersRepo.save(user);

    // Verifying the faculty member completes their verification task, if one exists.
    try {
      await this.tasks.completeForUser(user.id, 'faculty_verification');
    } catch (e) {
      this.log.warn(`Could not complete verification task: ${(e as Error).message}`);
    }
    return saved;
  }

  private applyWarning(user: User, message: string, category: string) {
    const history = Array.isArray(user.warnings) ? user.warnings : [];
    history.push({ message, category, date: new Date().toISOString() });
    user.warnings = history;
    user.warningCount = (user.warningCount || 0) + 1;
  }

  private applyBlock(user: User) {
    if (user.status === 'blocked') return;
    user.status = 'blocked';
    user.blockCount = (user.blockCount || 0) + 1;
  }

  async warnUser(userId: string, message: string, category = 'Policy Warning') {
    const user = await this.usersRepo.findOneBy({ id: userId });
    if (!user) throw new NotFoundException('User not found');
    this.applyWarning(user, message, category || 'Policy Warning');
    return this.usersRepo.save(user);
  }

  async blockUser(userId: string) {
    const user = await this.usersRepo.findOneBy({ id: userId });
    if (!user) throw new NotFoundException('User not found');
    this.applyBlock(user);
    return this.usersRepo.save(user);
  }

  async unblockUser(userId: string, adminId: string | null = null) {
    const user = await this.usersRepo.findOneBy({ id: userId });
    if (!user) throw new NotFoundException('User not found');
    if (user.status !== 'active') {
      user.status = 'active';
      const saved = await this.usersRepo.save(user);
      // Unblocking from All Users also closes any pending appeal and its reminders.
      try {
        await this.blockReviews.settlePendingForUser(userId, adminId);
      } catch (e) {
        this.log.warn(`Could not settle block review appeal: ${(e as Error).message}`);
      }
      return saved;
    }
    return user;
  }

  async assignBadgeTitle(userId: string, badgeTitle: string | null) {
    const user = await this.usersRepo.findOneBy({ id: userId });
    if (!user) throw new NotFoundException('User not found');
    user.badgeTitle = badgeTitle?.trim() || null;
    return this.usersRepo.save(user);
  }

  async resolveReport(
    reportId: string,
    status: 'dismissed' | 'warned' | 'blocked',
    adminNote?: string,
  ) {
    const saved = await this.dataSource.transaction(async (manager) => {
      const reports = manager.getRepository(Report);
      const users = manager.getRepository(User);

      const report = await reports.findOneBy({ id: reportId });
      if (!report) throw new NotFoundException('Report not found');
      if (report.status !== 'open' && report.status !== 'pending') {
        throw new ConflictException('This report is already resolved');
      }

      // Apply the moderation action first; if the reported user is missing
      // the transaction rolls back and the report stays open.
      if (status === 'warned' || status === 'blocked') {
        const target = await users.findOneBy({ id: report.reportedUserId });
        if (!target) throw new NotFoundException('Reported user not found');
        if (status === 'warned') {
          this.applyWarning(
            target,
            adminNote?.trim() || report.note || 'Warning issued from report review',
            report.category || 'Policy Warning',
          );
        } else {
          this.applyBlock(target);
        }
        await users.save(target);
      }

      report.status = status;
      if (adminNote !== undefined) {
        report.adminNote = adminNote.trim() || null;
      }
      return reports.save(report);
    });

    // The report is resolved, so its review task (if any) is done too.
    try {
      await this.tasks.completeForReport(reportId);
    } catch (e) {
      this.log.warn(`Could not complete review task for report ${reportId}: ${(e as Error).message}`);
    }
    return saved;
  }
}
