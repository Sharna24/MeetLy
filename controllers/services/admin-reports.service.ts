import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { existsSync } from 'fs';
import { basename, join } from 'path';
import { AdminReportQueryDto } from '../../models/dtos/admin-report-query.dto';
import { ReportActionDto, ReportActionType } from '../../models/dtos/report-action.dto';
import { EVIDENCE_UPLOAD_DIR } from '../../backend/src/common/storage';
import { isSeriousCategory } from '../../backend/src/config/report.config';
import { AdminAuditLog } from '../../models/entities/admin-audit-log.entity';
import { Block } from '../../models/entities/block.entity';
import { Report, ReportValidatedStatus } from '../../models/entities/report.entity';
import { ReportEvidence } from '../../models/entities/report-evidence.entity';
import { User } from '../../models/entities/user.entity';
import { Warning } from '../../models/entities/warning.entity';
import { AdminTasksService } from './admin-tasks.service';
import { NotificationsService } from './notifications.service';
import { effectiveReportStatus } from './reports.service';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EVIDENCE_FILE_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|gif|webp)$/i;

const ACTION_TAKEN_MESSAGE = 'Thanks for your report. After review, action was taken.';
const NO_ACTION_MESSAGE = 'Thanks for your report. After review, no action was needed.';

export interface Severity {
  level: 'Low' | 'Medium' | 'High';
  score: number;
  reasons: string[];
}

// A simple, explainable risk score for the accused user. It combines this report with
// their previous valid reports, warnings, suspensions and how many users blocked them.
export function computeSeverity(input: {
  category: string;
  previousValidCategories: string[];
  previousValidCount: number;
  warningsReceived: number;
  everSuspended: boolean;
  blockedByCount: number;
}): Severity {
  let score = 0;
  const reasons: string[] = [];

  const serious = isSeriousCategory(input.category) || input.previousValidCategories.some(isSeriousCategory);
  if (serious) {
    score += 1;
    reasons.push('Serious category reported');
  }
  // This report counts as one valid report.
  const validReports = input.previousValidCount + 1;
  if (validReports >= 3) {
    score += 1;
    reasons.push(`${validReports} valid reports in total`);
  }
  if (input.warningsReceived >= 1) {
    score += 1;
    reasons.push(`${input.warningsReceived} warning${input.warningsReceived === 1 ? '' : 's'} received`);
  }
  if (input.warningsReceived >= 3) {
    score += 1;
    reasons.push('Three or more warnings received');
  }
  if (input.everSuspended) {
    score += 2;
    reasons.push('Account was suspended before');
  }
  if (input.blockedByCount >= 3) {
    score += 2;
    reasons.push(`${input.blockedByCount} users blocked this account`);
  } else if (input.blockedByCount >= 1) {
    score += 1;
    reasons.push(`${input.blockedByCount} user${input.blockedByCount === 1 ? '' : 's'} blocked this account`);
  }

  const level: Severity['level'] = score >= 4 ? 'High' : score >= 2 ? 'Medium' : 'Low';
  return { level, score, reasons };
}

@Injectable()
export class AdminReportsService {
  private readonly log = new Logger('AdminReports');

  constructor(
    @InjectRepository(Report) private readonly reports: Repository<Report>,
    @InjectRepository(ReportEvidence) private readonly evidence: Repository<ReportEvidence>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Warning) private readonly warnings: Repository<Warning>,
    @InjectRepository(AdminAuditLog) private readonly audit: Repository<AdminAuditLog>,
    @InjectRepository(Block) private readonly blocks: Repository<Block>,
    private readonly dataSource: DataSource,
    private readonly tasks: AdminTasksService,
    private readonly notifications: NotificationsService,
  ) {}

  // ------------------------------------------------------------- admin reports table

  async list(query: AdminReportQueryDto) {
    const qb = this.reports.createQueryBuilder('r');

    // Map the new workflow status, with a fallback for reports resolved by the old flow.
    if (query.status === 'pending') {
      qb.andWhere("r.validatedStatus = 'pending'").andWhere("r.status IN ('open', 'pending')");
    } else if (query.status === 'reviewed') {
      qb.andWhere("r.validatedStatus = 'reviewed'");
    } else if (query.status === 'dismissed') {
      qb.andWhere("(r.validatedStatus = 'dismissed' OR (r.validatedStatus = 'pending' AND r.status = 'dismissed'))");
    } else if (query.status === 'resolved') {
      qb.andWhere(
        "(r.validatedStatus = 'resolved' OR (r.validatedStatus = 'pending' AND r.status IN ('warned', 'blocked', 'resolved')))",
      );
    }
    if (query.category) qb.andWhere('r.category = :category', { category: query.category });
    if (query.itemType) qb.andWhere('r.itemType = :itemType', { itemType: query.itemType });

    const dir = String(query.sort ?? 'desc').toUpperCase() === 'ASC' ? 'ASC' : 'DESC';
    qb.orderBy('r.createdAt', dir).addOrderBy('r.id', dir);

    const rows = await qb.getMany();
    const people = await this.loadPeople(rows.flatMap((r) => [r.reporterId, r.reportedUserId]));

    return rows.map((r) => {
      const reporter = people.get(r.reporterId);
      const accused = people.get(r.reportedUserId);
      return {
        id: r.id,
        reportId: r.id,
        reporter: this.briefUser(reporter, r.reporterId),
        accused: this.briefUser(accused, r.reportedUserId),
        reporterUsername: reporter ? reporter.name || reporter.email : null,
        accusedUsername: accused ? accused.name || accused.email : null,
        category: r.category,
        itemType: r.itemType ?? 'user',
        date: r.createdAt,
        createdAt: r.createdAt,
        status: effectiveReportStatus(r),
        legacyStatus: r.status,
        hasEvidence: Boolean(r.itemType && r.itemId),
      };
    });
  }

  // -------------------------------------------------------------- full report popup

  async getDetail(adminId: string, reportId: string) {
    const report = await this.reports.findOneBy({ id: reportId });
    if (!report) throw new NotFoundException('Report not found');

    const [reporter, accused] = await Promise.all([
      this.findUser(report.reporterId),
      this.findUser(report.reportedUserId),
    ]);

    const evidenceRows = await this.evidence.find({
      where: { reportId: report.id },
      order: { originalCreatedAt: 'ASC', capturedAt: 'ASC', id: 'ASC' },
    });
    const primaryRows = evidenceRows.filter((e) => !e.isContext);
    const primary = primaryRows[0] ?? null;
    const before = evidenceRows
      .filter((e) => e.isContext && e.contextDirection === 'before')
      .sort((a, b) => (b.contextIndex ?? 0) - (a.contextIndex ?? 0));
    const after = evidenceRows
      .filter((e) => e.isContext && e.contextDirection === 'after')
      .sort((a, b) => (a.contextIndex ?? 0) - (b.contextIndex ?? 0));
    const ordered = [...before, ...primaryRows, ...after];

    const history = await this.buildHistory(report, accused, reporter);

    // Opening the full report counts as viewing the evidence: write the audit row and
    // move a pending report to "reviewed" (never downgrade a legacy resolved row).
    await this.audit.save(
      this.audit.create({
        adminId,
        reportId: report.id,
        action: 'view_evidence',
        details: 'Opened the full report and evidence snapshot',
      }),
    );
    if (
      report.validatedStatus === 'pending' &&
      !['dismissed', 'warned', 'blocked', 'resolved'].includes(report.status)
    ) {
      report.validatedStatus = 'reviewed';
      await this.reports.save(report);
    }

    const auditRows = await this.audit.find({
      where: { reportId: report.id },
      relations: { admin: true },
      order: { createdAt: 'DESC', id: 'DESC' },
      take: 20,
    });

    return {
      id: report.id,
      reportId: report.id,
      status: effectiveReportStatus(report),
      legacyStatus: report.status,
      category: report.category,
      itemType: report.itemType ?? 'user',
      reason: report.note,
      note: report.note,
      adminNote: report.adminNote,
      actionTaken: report.actionTaken,
      createdAt: report.createdAt,
      resolvedAt: report.resolvedAt,
      reporter: this.fullUser(reporter, report.reporterId),
      accused: this.fullUser(accused, report.reportedUserId),
      evidence: {
        primary: primary ? this.serializeEvidence(primary) : null,
        items: ordered.map((e) => this.serializeEvidence(e)),
        contextBeforeCount: before.length,
        contextAfterCount: after.length,
        hasContext: before.length + after.length > 0,
      },
      history,
      severity: history.severity,
      auditLog: auditRows.map((a) => ({
        id: a.id,
        action: a.action,
        details: a.details,
        createdAt: a.createdAt,
        admin: a.admin ? { id: a.admin.id, name: a.admin.name, email: a.admin.email } : null,
      })),
    };
  }

  // ------------------------------------------------------------------ admin actions

  async applyAction(adminId: string, reportId: string, dto: ReportActionDto) {
    const note = dto.note?.trim();
    if (!note) throw new BadRequestException('An admin note is required for every action');
    if (dto.action === 'suspend' && !dto.durationDays) {
      throw new BadRequestException('A suspension duration (in days) is required');
    }

    let reporterId = '';
    let accusedId = '';
    let reporterMessage = '';
    let accusedMessage: string | null = null;
    let warning: { id: string; message: string; category: string } | null = null;
    let suspension: { durationDays: number; suspendedUntil: Date; reason: string } | null = null;
    let saved: Report;

    saved = await this.dataSource.transaction(async (manager) => {
        const reports = manager.getRepository(Report);
        const users = manager.getRepository(User);
        const warnings = manager.getRepository(Warning);

        const report = await reports.findOneBy({ id: reportId });
        if (!report) throw new NotFoundException('Report not found');
        const current = effectiveReportStatus(report);
        if (current === 'resolved' || current === 'dismissed') {
          throw new ConflictException('This report has already been resolved');
        }

        const now = new Date();
        const target = await users.findOneBy({ id: report.reportedUserId });
        if (!target && (dto.action === 'warn' || dto.action === 'suspend')) {
          throw new NotFoundException('Reported user not found');
        }
        reporterId = report.reporterId;
        accusedId = report.reportedUserId;

        report.adminNote = note;
        report.resolvedAt = now;

        if (dto.action === 'dismiss') {
          report.validatedStatus = 'dismissed';
          report.status = 'dismissed';
          report.actionTaken = 'dismissed';
          reporterMessage = NO_ACTION_MESSAGE;
        } else if (dto.action === 'warn') {
          const message = (dto.message ?? '').trim() || note;
          const row = await warnings.save(
            warnings.create({
              userId: target!.id,
              reportId: report.id,
              adminId,
              category: report.category,
              message,
            }),
          );
          warning = { id: row.id, message: row.message, category: row.category };

          target!.warningCount = (target!.warningCount || 0) + 1;
          const history = Array.isArray(target!.warnings) ? target!.warnings : [];
          history.push({ message, category: report.category, date: now.toISOString() });
          target!.warnings = history;
          await users.save(target!);

          report.validatedStatus = 'resolved';
          report.status = 'warned';
          report.actionTaken = 'warned';
          reporterMessage = ACTION_TAKEN_MESSAGE;
          accusedMessage = `You received a warning from Meetly moderation: ${message}`;
        } else if (dto.action === 'suspend') {
          const days = dto.durationDays as number;
          const reasonText = (dto.reason ?? '').trim() || note;
          const until = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);

          if (target!.status !== 'blocked') target!.blockCount = (target!.blockCount || 0) + 1;
          target!.status = 'blocked';
          target!.suspendedAt = now;
          target!.suspendedUntil = until;
          target!.suspensionReason = reasonText;
          await users.save(target!);

          report.validatedStatus = 'resolved';
          report.status = 'blocked'; // legacy status; block-review appeals look for this
          report.actionTaken = 'suspended';
          reporterMessage = ACTION_TAKEN_MESSAGE;
          accusedMessage = `Your account has been suspended for ${days} day${days === 1 ? '' : 's'} by Meetly moderation. Reason: ${reasonText}`;
          suspension = { durationDays: days, suspendedUntil: until, reason: reasonText };
        } else {
          // mark_resolved: close the report without a new punishment (for example the
          // accused was already handled by another report).
          report.validatedStatus = 'resolved';
          report.status = 'resolved';
          report.actionTaken = 'resolved';
          reporterMessage = ACTION_TAKEN_MESSAGE;
        }

        const updated = await reports.save(report);
        await manager.getRepository(AdminAuditLog).save(
          manager.create(AdminAuditLog, {
            adminId,
            reportId: report.id,
            action: dto.action,
            details: this.auditDetails(dto, note),
          }),
        );
        return updated;
    });

    // The report is closed, so its review task is done too.
    try {
      await this.tasks.completeForReport(reportId);
    } catch (e) {
      this.log.warn(`Could not complete review task for report ${reportId}: ${(e as Error).message}`);
    }

    let reporterNotified = false;
    let accusedNotified = false;
    try {
      if (reporterMessage && UUID_RE.test(reporterId) && reporterId !== adminId) {
        await this.notifications.notify({
          to: [reporterId],
          type: 'report_outcome',
          message: reporterMessage,
          link: '/notifications',
        });
        reporterNotified = true;
      }
      if (accusedMessage && UUID_RE.test(accusedId) && accusedId !== adminId) {
        await this.notifications.notify({
          to: [accusedId],
          type: dto.action === 'suspend' ? 'account_suspended' : 'account_warning',
          message: accusedMessage,
          link: '/notifications',
        });
        accusedNotified = true;
      }
    } catch (e) {
      // A notification problem must never undo a moderation action.
      this.log.warn(`Could not send moderation notifications for report ${reportId}: ${(e as Error).message}`);
    }

    return {
      id: saved.id,
      reportId: saved.id,
      action: dto.action,
      status: effectiveReportStatus(saved),
      legacyStatus: saved.status,
      actionTaken: saved.actionTaken,
      adminNote: saved.adminNote,
      resolvedAt: saved.resolvedAt,
      warning,
      suspension,
      reporterNotified,
      accusedNotified,
    };
  }

  // ------------------------------------------------ evidence image (admin-only route)

  async getEvidenceImage(adminId: string, file: string) {
    const safe = basename(file);
    if (safe !== file || !EVIDENCE_FILE_RE.test(safe)) {
      throw new BadRequestException('Invalid evidence image name');
    }
    const row = await this.evidence.findOneBy({ evidenceImageFile: safe });
    if (!row) throw new NotFoundException('Evidence image not found');
    const path = join(EVIDENCE_UPLOAD_DIR, safe);
    if (!existsSync(path)) throw new NotFoundException('Evidence image not found');

    await this.audit.save(
      this.audit.create({
        adminId,
        reportId: row.reportId,
        action: 'view_evidence_image',
        details: 'Opened an evidence image',
      }),
    );
    return { path };
  }

  // ------------------------------------------------------------------------- history

  private async buildHistory(report: Report, accused: User | null, reporter: User | null) {
    const againstAccused = await this.reports.find({
      where: { reportedUserId: report.reportedUserId },
      order: { createdAt: 'DESC' },
    });
    const previous = againstAccused.filter((r) => r.id !== report.id);
    const previousValid = previous.filter((r) => effectiveReportStatus(r) !== 'dismissed');
    const dismissedCount = previous.filter((r) => effectiveReportStatus(r) === 'dismissed').length;

    const warningRows = accused
      ? await this.warnings.find({
          where: { userId: accused.id },
          relations: { admin: true },
          order: { createdAt: 'DESC' },
        })
      : [];
    const legacyWarnings = Array.isArray(accused?.warnings) ? accused!.warnings : [];
    const warningsReceived = Math.max(accused?.warningCount ?? 0, warningRows.length, legacyWarnings.length);
    const warnings =
      warningRows.length > 0
        ? warningRows.map((w) => ({
            id: w.id,
            message: w.message,
            category: w.category,
            createdAt: w.createdAt,
            reportId: w.reportId,
            admin: w.admin ? { id: w.admin.id, name: w.admin.name, email: w.admin.email } : null,
          }))
        : legacyWarnings.map((w) => ({
            id: null,
            message: w.message,
            category: w.category,
            createdAt: w.date,
            reportId: null,
            admin: null,
          }));

    const blockedByCount = accused ? await this.blocks.count({ where: { blockedId: accused.id } }) : 0;
    const reporterBlockedAccused =
      UUID_RE.test(report.reporterId) && UUID_RE.test(report.reportedUserId)
        ? (await this.blocks.count({ where: { blockerId: report.reporterId, blockedId: report.reportedUserId } })) > 0
        : false;

    const everSuspended = Boolean(accused?.suspendedAt);
    const severity = computeSeverity({
      category: report.category,
      previousValidCategories: previousValid.map((r) => r.category),
      previousValidCount: previousValid.length,
      warningsReceived,
      everSuspended,
      blockedByCount,
    });

    return {
      previousReports: previousValid.map((r) => ({
        id: r.id,
        category: r.category,
        date: r.createdAt,
        status: effectiveReportStatus(r),
        actionTaken: r.actionTaken,
      })),
      previousValidCount: previousValid.length,
      dismissedCount,
      warningsReceived,
      warnings,
      everSuspended,
      suspendedAt: accused?.suspendedAt ?? null,
      suspendedUntil: accused?.suspendedUntil ?? null,
      suspensionReason: accused?.suspensionReason ?? null,
      currentlySuspended: accused?.status === 'blocked',
      accountStatus: accused?.status ?? null,
      blockedByCount,
      reporterBlockedAccused,
      reporterBlockedAccusedAfterReport: reporterBlockedAccused,
      severity,
    };
  }

  // ------------------------------------------------------------------------- helpers

  private async loadPeople(ids: string[]) {
    const valid = [...new Set(ids.filter((id) => UUID_RE.test(id)))];
    if (valid.length === 0) return new Map<string, User>();
    const users = await this.users.find({ where: valid.map((id) => ({ id })) });
    return new Map(users.map((u) => [u.id, u]));
  }

  private async findUser(id: string) {
    if (!UUID_RE.test(id)) return null;
    return this.users.findOneBy({ id });
  }

  private briefUser(user: User | undefined | null, fallbackId: string) {
    return {
      id: user?.id ?? fallbackId,
      username: user ? user.name || user.email : null,
      name: user?.name ?? null,
      email: user?.email ?? null,
    };
  }

  private fullUser(user: User | null, fallbackId: string) {
    return {
      id: user?.id ?? fallbackId,
      username: user ? user.name || user.email : null,
      name: user?.name ?? null,
      email: user?.email ?? null,
      avatarUrl: user?.avatarUrl ?? null,
      role: user?.role ?? null,
      department: user?.department ?? null,
      status: user?.status ?? null,
      isVerified: user?.isVerified ?? null,
      ghostMode: user?.ghostMode ?? null,
      warningCount: user?.warningCount ?? 0,
      blockCount: user?.blockCount ?? 0,
      suspendedAt: user?.suspendedAt ?? null,
      suspendedUntil: user?.suspendedUntil ?? null,
      suspensionReason: user?.suspensionReason ?? null,
      createdAt: user?.createdAt ?? null,
    };
  }

  private serializeEvidence(e: ReportEvidence) {
    return {
      id: e.id,
      itemType: e.itemType,
      originalItemId: e.originalItemId,
      senderId: e.senderId,
      receiverId: e.receiverId,
      senderLabel: e.senderLabel,
      receiverLabel: e.receiverLabel,
      sender: e.senderId ? { id: e.senderId, label: e.senderLabel } : null,
      receiver: e.receiverId ? { id: e.receiverId, label: e.receiverLabel } : null,
      textContent: e.textContent,
      imageUrl: e.imageUrl,
      evidenceImageUrl: e.evidenceImageFile ? `/admin/reports/evidence-image/${e.evidenceImageFile}` : null,
      metadata: e.metadata,
      originalCreatedAt: e.originalCreatedAt,
      capturedAt: e.capturedAt,
      isContext: e.isContext,
      contextDirection: e.contextDirection,
      contextIndex: e.contextIndex,
    };
  }

  private auditDetails(dto: ReportActionDto, note: string) {
    const extra = dto.action === 'suspend' ? ` for ${dto.durationDays} day(s)` : '';
    return `${dto.action}${extra}. Note: ${note}`.slice(0, 2000);
  }
}

// Kept for callers that want the same workflow mapping without importing the reports service.
export type { ReportActionType, ReportValidatedStatus };
