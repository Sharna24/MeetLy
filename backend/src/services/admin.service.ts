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
import { Warning } from '../models/warning.entity';
import { AdminAuditLog } from '../models/admin-audit-log.entity';
import { AdminUpdateProfileDto } from '../dtos/admin-update-profile.dto';
import { AdminTasksService } from './admin-tasks.service';
import { BlockReviewsService } from './block-reviews.service';
import { NotificationsService } from './notifications.service';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class AdminService {
  private readonly log = new Logger('Admin');

  constructor(
    @InjectRepository(User) private usersRepo: Repository<User>,
    @InjectRepository(Report) private reportsRepo: Repository<Report>,
    private dataSource: DataSource,
    private readonly tasks: AdminTasksService,
    private readonly blockReviews: BlockReviewsService,
    private readonly notifications: NotificationsService,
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

  async blockUser(userId: string, note?: string) {
    const user = await this.usersRepo.findOneBy({ id: userId });
    if (!user) throw new NotFoundException('User not found');
    const reason = note?.trim();
    const wasBlocked = user.status === 'blocked';
    this.applyBlock(user);
    // Direct blocks are indefinite, but remember when and why for the block-review popup.
    // Always refresh the reason for a newly blocked user so an old suspension's reason
    // cannot leak into a later, unrelated block.
    if (!wasBlocked) {
      user.suspendedAt = new Date();
      user.suspensionReason = reason || 'Blocked by admin';
    } else if (reason) {
      user.suspensionReason = reason;
    }
    user.suspendedUntil = null;
    return this.usersRepo.save(user);
  }

  async unblockUser(userId: string, adminId: string | null = null) {
    const user = await this.usersRepo.findOneBy({ id: userId });
    if (!user) throw new NotFoundException('User not found');
    if (user.status !== 'active' || user.suspendedUntil) {
      user.status = 'active';
      user.suspendedUntil = null;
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

  // Legacy endpoint (PATCH /admin/reports/:id) kept working for older clients and the
  // block-review appeal flow. It writes the same validated status, warning rows, audit
  // log rows and notifications as the new moderation action endpoint.
  async resolveReport(
    reportId: string,
    status: 'dismissed' | 'warned' | 'blocked',
    adminNote?: string,
    adminId: string | null = null,
  ) {
    let reporterId = '';
    let accusedId: string | null = null;
    let accusedMessage: string | null = null;
    let reporterMessage = '';

    const saved = await this.dataSource.transaction(async (manager) => {
      const reports = manager.getRepository(Report);
      const users = manager.getRepository(User);
      const warningsRepo = manager.getRepository(Warning);
      const auditRepo = manager.getRepository(AdminAuditLog);

      const report = await reports.findOneBy({ id: reportId });
      if (!report) throw new NotFoundException('Report not found');
      if (
        ['resolved', 'dismissed'].includes(report.validatedStatus) ||
        ['dismissed', 'warned', 'blocked', 'resolved'].includes(report.status)
      ) {
        throw new ConflictException('This report is already resolved');
      }

      const now = new Date();
      reporterId = report.reporterId;
      accusedId = report.reportedUserId;

      // Apply the moderation action first; if the reported user is missing
      // the transaction rolls back and the report stays open.
      if (status === 'warned' || status === 'blocked') {
        const target = await users.findOneBy({ id: report.reportedUserId });
        if (!target) throw new NotFoundException('Reported user not found');
        if (status === 'warned') {
          const message = adminNote?.trim() || report.note || 'Warning issued from report review';
          this.applyWarning(target, message, report.category || 'Policy Warning');
          await warningsRepo.save(
            warningsRepo.create({
              userId: target.id,
              reportId: report.id,
              adminId,
              category: report.category || 'Policy Warning',
              message,
            }),
          );
          report.actionTaken = 'warned';
          accusedMessage = `You received a warning from Meetly moderation: ${message}`;
          reporterMessage = 'Thanks for your report. After review, action was taken.';
        } else {
          this.applyBlock(target);
          // A legacy block is an indefinite suspension; remember when for the history panel.
          target.suspendedAt = now;
          target.suspendedUntil = null;
          target.suspensionReason = adminNote?.trim() || 'Blocked by admin';
          report.actionTaken = 'suspended';
          accusedMessage = 'Your account has been blocked by Meetly moderation.';
          reporterMessage = 'Thanks for your report. After review, action was taken.';
        }
        await users.save(target);
      } else {
        report.actionTaken = 'dismissed';
        reporterMessage = 'Thanks for your report. After review, no action was needed.';
      }

      report.status = status; // kept for older features (block-review appeals look for 'blocked')
      report.validatedStatus = status === 'dismissed' ? 'dismissed' : 'resolved';
      report.resolvedAt = now;
      if (adminNote !== undefined) {
        report.adminNote = adminNote.trim() || null;
      }
      const updated = await reports.save(report);

      if (adminId) {
        const auditAction = status === 'dismissed' ? 'dismiss' : status === 'warned' ? 'warn' : 'suspend';
        await auditRepo.save(
          auditRepo.create({
            adminId,
            reportId: report.id,
            action: auditAction,
            details: `${adminNote?.trim() || 'Resolved via legacy report endpoint'} (legacy flow)`,
          }),
        );
      }
      return updated;
    });

    // The report is resolved, so its review task (if any) is done too.
    try {
      await this.tasks.completeForReport(reportId);
    } catch (e) {
      this.log.warn(`Could not complete review task for report ${reportId}: ${(e as Error).message}`);
    }

    try {
      if (reporterMessage && UUID_RE.test(reporterId) && reporterId !== adminId) {
        await this.notifications.notify({
          to: [reporterId],
          type: 'report_outcome',
          message: reporterMessage,
          link: '/notifications',
        });
      }
      if (accusedMessage && accusedId && UUID_RE.test(accusedId) && accusedId !== adminId) {
        await this.notifications.notify({
          to: [accusedId],
          type: status === 'blocked' ? 'account_suspended' : 'account_warning',
          message: accusedMessage,
          link: '/notifications',
        });
      }
    } catch (e) {
      this.log.warn(`Could not send moderation notifications for report ${reportId}: ${(e as Error).message}`);
    }
    return saved;
  }
}
