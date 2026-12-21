import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { User } from '../../models/entities/user.entity';
import { Report } from '../../models/entities/report.entity';
import { Warning } from '../../models/entities/warning.entity';
import { AdminAuditLog } from '../../models/entities/admin-audit-log.entity';
import { BadgeRequest } from '../../models/entities/badge-request.entity';
import { BlockReviewRequest } from '../../models/entities/block-review-request.entity';
import { AdminUpdateProfileDto } from '../../models/dtos/admin-update-profile.dto';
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

  async warnUser(
    userId: string,
    message: string,
    category = 'Policy Warning',
    adminId: string | null = null,
  ) {
    const user = await this.usersRepo.findOneBy({ id: userId });
    if (!user) throw new NotFoundException('User not found');

    const finalCategory = category || 'Policy Warning';
    const finalMessage = message?.trim() || 'Warning issued by admin';

    this.applyWarning(user, finalMessage, finalCategory);
    const saved = await this.usersRepo.save(user);

    // 1. Insert row into public.warnings table
    const warningsRepo = this.dataSource.getRepository(Warning);
    await warningsRepo.save(
      warningsRepo.create({
        userId: user.id,
        reportId: null,
        adminId,
        category: finalCategory,
        message: finalMessage,
      }),
    );

    // 2. Notify the student on /notifications
    try {
      await this.notifications.notify({
        to: [user.id],
        type: 'account_warning',
        message: `You received a warning from Meetly moderation: ${finalMessage}`,
        link: '/notifications',
      });
    } catch (e) {
      this.log.warn(`Could not send warning notification: ${(e as Error).message}`);
    }

    return saved;
  }

  async blockUser(userId: string, note?: string, adminId: string | null = null) {
    const user = await this.usersRepo.findOneBy({ id: userId });
    if (!user) throw new NotFoundException('User not found');
    const reason = note?.trim();
    const wasBlocked = user.status === 'blocked';
    this.applyBlock(user);
    if (!wasBlocked) {
      user.suspendedAt = new Date();
      user.suspensionReason = reason || 'Blocked by admin';
    } else if (reason) {
      user.suspensionReason = reason;
    }
    user.suspendedUntil = null;
    const saved = await this.usersRepo.save(user);

    // Record direct block action in audit log so All Users block history stays complete.
    try {
      const auditRepo = this.dataSource.getRepository(AdminAuditLog);
      await auditRepo.save(
        auditRepo.create({
          adminId,
          reportId: null,
          action: 'block',
          details: `[user:${user.id}] ${reason || 'Blocked by admin'}`,
        }),
      );
    } catch (e) {
      this.log.warn(`Could not record block audit log: ${(e as Error).message}`);
    }
    return saved;
  }

  async unblockUser(userId: string, adminId: string | null = null) {
    const user = await this.usersRepo.findOneBy({ id: userId });
    if (!user) throw new NotFoundException('User not found');
    if (user.status !== 'active' || user.suspendedUntil) {
      user.status = 'active';
      user.suspendedUntil = null;
      const saved = await this.usersRepo.save(user);
      try {
        const auditRepo = this.dataSource.getRepository(AdminAuditLog);
        await auditRepo.save(
          auditRepo.create({
            adminId,
            reportId: null,
            action: 'unblock',
            details: `[user:${user.id}] Unblocked by admin`,
          }),
        );
      } catch (e) {
        this.log.warn(`Could not record unblock audit log: ${(e as Error).message}`);
      }
      try {
        await this.blockReviews.settlePendingForUser(userId, adminId);
      } catch (e) {
        this.log.warn(`Could not settle block review appeal: ${(e as Error).message}`);
      }
      return saved;
    }
    return user;
  }

  // Full moderation & activity breakdown shown when an admin clicks a user on All Users.
  async getUserDetails(userId: string) {
    const user = await this.usersRepo.findOneBy({ id: userId });
    if (!user) throw new NotFoundException('User not found');

    const warningsRepo = this.dataSource.getRepository(Warning);
    const badgeReqRepo = this.dataSource.getRepository(BadgeRequest);
    const blockReviewRepo = this.dataSource.getRepository(BlockReviewRequest);
    const auditRepo = this.dataSource.getRepository(AdminAuditLog);
    const userTag = `[user:${user.id}]`;

    const [
      postRes,
      commentRes,
      directChatRes,
      groupChatRes,
      warningRows,
      badgeRequests,
      blockReports,
      blockAppeals,
      directAuditRows,
    ] = await Promise.all([
      this.dataSource.query<{ n: string }[]>(
        `SELECT COUNT(*)::text AS n FROM posts WHERE "authorId" = $1`,
        [user.id],
      ),
      this.dataSource.query<{ n: string }[]>(
        `SELECT COUNT(*)::text AS n FROM post_comments WHERE "authorId" = $1`,
        [user.id],
      ),
      this.dataSource.query<{ n: string }[]>(
        `SELECT COUNT(*)::text AS n FROM messages WHERE "senderId" = $1`,
        [user.id],
      ),
      this.dataSource.query<{ n: string }[]>(
        `SELECT COUNT(*)::text AS n FROM group_messages WHERE "senderId" = $1`,
        [user.id],
      ),
      warningsRepo.find({
        where: { userId: user.id },
        relations: { admin: true },
        order: { createdAt: 'DESC' },
      }),
      badgeReqRepo.find({
        where: { userId: user.id },
        relations: { awardedBy: true },
        order: { createdAt: 'DESC' },
      }),
      this.reportsRepo
        .createQueryBuilder('r')
        .where('r."reportedUserId" = :uid', { uid: user.id })
        .andWhere(`(r."actionTaken" = 'suspended' OR r.status = 'blocked')`)
        .orderBy('COALESCE(r."resolvedAt", r."createdAt")', 'DESC')
        .getMany(),
      blockReviewRepo.find({
        where: { userId: user.id },
        relations: { reviewedBy: true },
        order: { createdAt: 'DESC' },
      }),
      auditRepo
        .createQueryBuilder('a')
        .leftJoinAndSelect('a.admin', 'admin')
        .where('a."reportId" IS NULL')
        .andWhere(`a.action IN ('block', 'unblock')`)
        .andWhere('a.details LIKE :prefix', { prefix: `${userTag}%` })
        .orderBy('a."createdAt"', 'DESC')
        .getMany(),
    ]);

    const postCount = Number(postRes[0]?.n ?? 0);
    const commentCount = Number(commentRes[0]?.n ?? 0);
    const directChatCount = Number(directChatRes[0]?.n ?? 0);
    const groupChatCount = Number(groupChatRes[0]?.n ?? 0);
    const chatCount = directChatCount + groupChatCount;

    // Merge formal warnings table rows with any legacy JSON warnings not already stored there.
    const warnings: {
      id: string;
      category: string;
      message: string;
      date: string;
      reportId: string | null;
      admin: { id: string; name: string | null; email: string } | null;
      source: 'table' | 'legacy';
    }[] = warningRows.map((w) => ({
      id: w.id,
      category: w.category,
      message: w.message,
      date: w.createdAt.toISOString(),
      reportId: w.reportId,
      admin: w.admin ? { id: w.admin.id, name: w.admin.name, email: w.admin.email } : null,
      source: 'table',
    }));

    const legacyWarnings = Array.isArray(user.warnings) ? user.warnings : [];
    legacyWarnings.forEach((lw, idx) => {
      const lwTime = new Date(lw.date).getTime();
      const alreadyStored = warnings.some(
        (w) =>
          w.message === lw.message &&
          w.category === lw.category &&
          Number.isFinite(lwTime) &&
          Math.abs(new Date(w.date).getTime() - lwTime) < 60_000,
      );
      if (!alreadyStored) {
        warnings.push({
          id: `legacy-${idx}`,
          category: lw.category || 'Policy Warning',
          message: lw.message,
          date: lw.date,
          reportId: null,
          admin: null,
          source: 'legacy',
        });
      }
    });
    warnings.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    // Build unified block/unblock/appeal timeline.
    const blockHistory: {
      id: string;
      type: 'blocked' | 'unblocked' | 'appeal';
      label: string;
      reason: string | null;
      date: string;
      by: { id: string; name: string | null; email: string } | null;
      status?: string;
    }[] = [];

    for (const a of directAuditRows) {
      const cleanDetails = (a.details || '').startsWith(userTag)
        ? (a.details || '').slice(userTag.length).trim()
        : a.details;
      blockHistory.push({
        id: `audit-${a.id}`,
        type: a.action === 'unblock' ? 'unblocked' : 'blocked',
        label: a.action === 'unblock' ? 'Unblocked by admin' : 'Blocked by admin',
        reason: cleanDetails || null,
        date: a.createdAt.toISOString(),
        by: a.admin ? { id: a.admin.id, name: a.admin.name, email: a.admin.email } : null,
      });
    }

    for (const r of blockReports) {
      const when = r.resolvedAt ?? r.createdAt;
      blockHistory.push({
        id: `report-${r.id}`,
        type: 'blocked',
        label: `Blocked from report (${r.category})`,
        reason: r.adminNote || r.note || null,
        date: when.toISOString(),
        by: null,
      });
    }

    for (const appeal of blockAppeals) {
      const statusLabel =
        appeal.status === 'approved'
          ? 'Block appeal approved'
          : appeal.status === 'rejected'
            ? 'Block appeal rejected'
            : 'Block appeal submitted (pending)';
      blockHistory.push({
        id: `appeal-${appeal.id}`,
        type: 'appeal',
        label: statusLabel,
        reason: appeal.status === 'pending' ? `Requested review using ${appeal.email}` : null,
        date: (appeal.reviewedAt ?? appeal.createdAt).toISOString(),
        by: appeal.reviewedBy
          ? { id: appeal.reviewedBy.id, name: appeal.reviewedBy.name, email: appeal.reviewedBy.email }
          : null,
        status: appeal.status,
      });
    }

    // Ensure a pre-existing suspension saved on the user row still shows even without an audit row.
    if (user.suspendedAt) {
      const suspTime = user.suspendedAt.getTime();
      const hasMatchingBlock = blockHistory.some(
        (b) => b.type === 'blocked' && Math.abs(new Date(b.date).getTime() - suspTime) < 60_000,
      );
      if (!hasMatchingBlock) {
        blockHistory.push({
          id: 'current-suspension',
          type: 'blocked',
          label: user.status === 'blocked' ? 'Current block' : 'Previous block',
          reason: user.suspensionReason || 'Blocked by admin',
          date: user.suspendedAt.toISOString(),
          by: null,
        });
      }
    }
    blockHistory.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        avatarUrl: user.avatarUrl,
        department: user.department,
        studentId: user.studentId,
        role: user.role,
        status: user.status,
        isVerified: user.isVerified,
        ghostMode: user.ghostMode,
        bio: user.bio,
        badgeTitle: user.badgeTitle,
        warningCount: user.warningCount || 0,
        blockCount: user.blockCount || 0,
        suspendedAt: user.suspendedAt,
        suspendedUntil: user.suspendedUntil,
        suspensionReason: user.suspensionReason,
        createdAt: user.createdAt,
        lastLoginAt: user.lastLoginAt,
      },
      activity: {
        postCount,
        commentCount,
        directChatCount,
        groupChatCount,
        chatCount,
        overallScore: postCount * 3 + commentCount * 2 + chatCount,
      },
      badges: {
        current: user.badgeTitle,
        history: badgeRequests.map((br) => ({
          id: br.id,
          title: br.title,
          category: br.category,
          status: br.status,
          reason: br.reason,
          createdAt: br.createdAt,
          respondedAt: br.respondedAt,
          awardedBy: br.awardedBy
            ? { id: br.awardedBy.id, name: br.awardedBy.name, email: br.awardedBy.email }
            : null,
        })),
      },
      warnings,
      blockHistory,
    };
  }

  async assignBadgeTitle(userId: string, badgeTitle: string | null) {
    const user = await this.usersRepo.findOneBy({ id: userId });
    if (!user) throw new NotFoundException('User not found');

    const trimmed = badgeTitle?.trim() || null;
    user.badgeTitle = trimmed;
    const saved = await this.usersRepo.save(user);

    // Notify the user when a badge is assigned or updated
    if (trimmed) {
      try {
        await this.notifications.notify({
          to: [user.id],
          type: 'account_warning', // uses an existing allowed type in NotificationsService
          message: `You have been awarded a badge: ${trimmed}`,
          link: '/notifications',
        });
      } catch (e) {
        this.log.warn(`Could not send badge notification: ${(e as Error).message}`);
      }
    }

    return saved;
  }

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

      report.status = status;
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