import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, FindOptionsWhere, In, Repository } from 'typeorm';
import { AdminAuditLog } from '../../models/entities/admin-audit-log.entity';
import { BlockReviewRequest } from '../../models/entities/block-review-request.entity';
import { Report } from '../../models/entities/report.entity';
import { User } from '../../models/entities/user.entity';
import { CreateBlockReviewDto } from '../../models/dtos/create-block-review.dto';
import { BlockReviewQueryDto } from '../../models/dtos/block-review-query.dto';
import { AdminTasksService } from './admin-tasks.service';

@Injectable()
export class BlockReviewsService {
  private readonly log = new Logger('BlockReviews');

  constructor(
    @InjectRepository(BlockReviewRequest) private readonly requests: Repository<BlockReviewRequest>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Report) private readonly reports: Repository<Report>,
    @InjectRepository(AdminAuditLog) private readonly auditLogs: Repository<AdminAuditLog>,
    private readonly dataSource: DataSource,
    private readonly tasks: AdminTasksService,
  ) {}

  // The most recent appeal from this user, used when a blocked user tries to log in.
  latestForUser(userId: string) {
    return this.requests.findOne({
      where: { userId },
      order: { createdAt: 'DESC' },
    });
  }

  // Public: a blocked user submits their email to ask for a review.
  async create(dto: CreateBlockReviewDto) {
    const email = dto.email.trim().toLowerCase();
    const user = await this.users.findOneBy({ email });

    // The email must belong to an account that is actually blocked right now.
    if (!user || user.status !== 'blocked') {
      throw new BadRequestException('No blocked account was found with that email');
    }

    const existing = await this.requests.findOneBy({ userId: user.id, status: 'pending' });
    if (existing) {
      throw new ConflictException('You already have a pending review request');
    }

    // Remember the report that led to the block, so the admin sees it in the popup.
    const report = await this.reports.findOne({
      where: { reportedUserId: user.id, status: 'blocked' },
      order: { createdAt: 'DESC' },
    });

    const request = await this.requests.save(
      this.requests.create({
        userId: user.id,
        email,
        reportId: report?.id ?? null,
        status: 'pending',
        reviewedAt: null,
        reviewedById: null,
      }),
    );

    // Creates the admin task and sends the "new task" notification to every admin.
    try {
      await this.tasks.createForBlockReview(user);
    } catch (e) {
      this.log.warn(`Could not create block review task: ${(e as Error).message}`);
    }

    return {
      id: request.id,
      status: request.status,
      createdAt: request.createdAt,
      message: 'Your review request has been sent to the admins.',
    };
  }

  // Admin: list appeals (optionally filtered by status).
  async list(query: BlockReviewQueryDto) {
    const where: FindOptionsWhere<BlockReviewRequest> = {};
    if (query.status) where.status = query.status;

    const rows = await this.requests.find({
      where,
      relations: { user: true, report: true, reviewedBy: true },
      order: { createdAt: 'DESC' },
    });
    const reporters = await this.reporterMap(rows);
    const actions = await this.actionMap(rows);
    return rows.map((r) => this.serialize(r, reporters, actions));
  }

  async get(id: string) {
    const row = await this.findOne(id);
    const reporters = await this.reporterMap([row]);
    const actions = await this.actionMap([row]);
    return this.serialize(row, reporters, actions);
  }

  // Admin clicks "Unblock": the request is approved and the user can log in again.
  async unblock(id: string, adminId: string) {
    await this.dataSource.transaction(async (manager) => {
      const requests = manager.getRepository(BlockReviewRequest);
      const users = manager.getRepository(User);

      const request = await requests.findOneBy({ id });
      if (!request) throw new NotFoundException('Block review request not found');
      if (request.status !== 'pending') {
        throw new ConflictException('This review request has already been processed');
      }

      const user = await users.findOneBy({ id: request.userId });
      if (!user) throw new NotFoundException('User not found');

      user.status = 'active';
      user.suspendedUntil = null;
      await users.save(user);

      request.status = 'approved';
      request.reviewedAt = new Date();
      request.reviewedById = adminId;
      await requests.save(request);
    });

    await this.completeTask(id, null);
    return this.get(id);
  }

  // Admin clicks "Reject": the request is closed and the user stays blocked.
  async reject(id: string, adminId: string) {
    const request = await this.requests.findOneBy({ id });
    if (!request) throw new NotFoundException('Block review request not found');
    if (request.status !== 'pending') {
      throw new ConflictException('This review request has already been processed');
    }

    request.status = 'rejected';
    request.reviewedAt = new Date();
    request.reviewedById = adminId;
    await this.requests.save(request);

    await this.completeTask(id, request.userId);
    return this.get(id);
  }

  // If an admin unblocks the user from the All Users page, any pending appeal is approved
  // automatically and the related task is closed so reminders stop.
  async settlePendingForUser(userId: string, adminId: string | null) {
    const pending = await this.requests.findBy({ userId, status: 'pending' });
    if (pending.length > 0) {
      const now = new Date();
      for (const request of pending) {
        request.status = 'approved';
        request.reviewedAt = now;
        request.reviewedById = adminId;
      }
      await this.requests.save(pending);
    }

    try {
      await this.tasks.completeForUser(userId, 'block_review');
    } catch (e) {
      this.log.warn(`Could not complete block review task: ${(e as Error).message}`);
    }
    return pending.length;
  }

  // ------------------------------------------------------------------ helpers

  private async findOne(id: string) {
    const row = await this.requests.findOne({
      where: { id },
      relations: { user: true, report: true, reviewedBy: true },
    });
    if (!row) throw new NotFoundException('Block review request not found');
    return row;
  }

  private async completeTask(requestId: string, userId: string | null) {
    try {
      let target = userId;
      if (!target) {
        const request = await this.requests.findOneBy({ id: requestId });
        target = request?.userId ?? null;
      }
      if (target) await this.tasks.completeForUser(target, 'block_review');
    } catch (e) {
      this.log.warn(`Could not complete block review task: ${(e as Error).message}`);
    }
  }

  private async reporterMap(rows: BlockReviewRequest[]) {
    const ids = [
      ...new Set(rows.map((r) => r.report?.reporterId).filter((v): v is string => Boolean(v))),
    ];
    if (ids.length === 0) return new Map<string, User>();
    const users = await this.users.find({ where: { id: In(ids) } });
    return new Map(users.map((u) => [u.id, u]));
  }

  // Latest moderation action (who suspended/warned, when) for each linked report,
  // so the block-review popup can show who blocked the user and their note.
  private async actionMap(rows: BlockReviewRequest[]) {
    const ids = [
      ...new Set(rows.map((r) => r.report?.id).filter((v): v is string => Boolean(v))),
    ];
    if (ids.length === 0) return new Map<string, AdminAuditLog>();
    const logs = await this.auditLogs.find({
      where: { reportId: In(ids), action: In(['suspend', 'warn', 'block', 'mark_resolved']) },
      relations: { admin: true },
      order: { createdAt: 'DESC' },
    });
    const map = new Map<string, AdminAuditLog>();
    for (const log of logs) {
      if (log.reportId && !map.has(log.reportId)) map.set(log.reportId, log);
    }
    return map;
  }

  private serialize(
    request: BlockReviewRequest,
    reporters: Map<string, User>,
    actions: Map<string, AdminAuditLog>,
  ) {
    const reporter = request.report ? reporters.get(request.report.reporterId) : undefined;
    const action = request.report ? actions.get(request.report.id) : undefined;
    return {
      id: request.id,
      status: request.status,
      email: request.email,
      createdAt: request.createdAt,
      reviewedAt: request.reviewedAt,
      user: this.userLite(request.user),
      report: request.report
        ? {
            id: request.report.id,
            reporterId: request.report.reporterId,
            reportedUserId: request.report.reportedUserId,
            category: request.report.category,
            note: request.report.note,
            status: request.report.status,
            actionTaken: request.report.actionTaken ?? null,
            adminNote: request.report.adminNote,
            resolvedAt: request.report.resolvedAt ?? null,
            createdAt: request.report.createdAt,
            reporter: reporter ? this.briefUser(reporter) : null,
            // The admin who applied the suspension/warning and their audit note.
            handledBy: action?.admin ? this.briefUser(action.admin) : null,
            handledAt: action?.createdAt ?? null,
            handledAction: action?.action ?? null,
          }
        : null,
      reviewedBy: request.reviewedBy ? this.briefUser(request.reviewedBy) : null,
    };
  }

  private briefUser(user: User) {
    return { id: user.id, name: user.name, email: user.email };
  }

  private userLite(user: User | null) {
    if (!user) return null;
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      avatarUrl: user.avatarUrl,
      role: user.role,
      department: user.department,
      isVerified: user.isVerified,
      status: user.status,
      ghostMode: user.ghostMode,
      warningCount: user.warningCount,
      blockCount: user.blockCount,
      badgeTitle: user.badgeTitle,
      // Why and until when the account is blocked (shown during block review).
      suspendedAt: user.suspendedAt ?? null,
      suspendedUntil: user.suspendedUntil ?? null,
      suspensionReason: user.suspensionReason ?? null,
    };
  }
}
