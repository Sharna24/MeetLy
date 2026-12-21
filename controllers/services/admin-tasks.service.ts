import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, LessThan, Not, Repository } from 'typeorm';
import { AdminTask, TaskStatus, TaskType } from '../../models/entities/admin-task.entity';
import { BlockReviewRequest } from '../../models/entities/block-review-request.entity';
import { Report } from '../../models/entities/report.entity';
import { User } from '../../models/entities/user.entity';
import { CreateAdminTaskDto } from '../../models/dtos/create-admin-task.dto';
import { UpdateAdminTaskDto } from '../../models/dtos/update-admin-task.dto';
import { TaskQueryDto } from '../../models/dtos/task-query.dto';
import { NotificationsService } from './notifications.service';

const DUE_SOON_WINDOW_MS = 2 * 60 * 60 * 1000;
const OVERDUE_REPEAT_MS = 24 * 60 * 60 * 1000;
const AUTO_TASK_LIFETIME_MS = 24 * 60 * 60 * 1000;

// Categories that need an admin's attention first. The report form accepts free text,
// so we match on the beginning of any serious word rather than requiring an exact value.
const SERIOUS_REPORT_WORDS = [
  'harass',
  'abuse',
  'bully',
  'threat',
  'violen',
  'hate',
  'sexual',
  'stalk',
  'doxx',
  'impersonat',
  'fake profile',
  'fake account',
  'assault',
  'self-harm',
  'suicide',
];

export function isSeriousReportCategory(category: string): boolean {
  const text = category.toLowerCase();
  return SERIOUS_REPORT_WORDS.some((word) => text.includes(word));
}

const TASK_NOTIFICATION_PREFIX = {
  task_assigned: 'New task',
  task_due_soon: 'Task due soon',
  task_overdue: 'Task overdue',
} as const;

@Injectable()
export class AdminTasksService {
  private readonly log = new Logger('AdminTasks');

  constructor(
    @InjectRepository(AdminTask) private readonly tasks: Repository<AdminTask>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Report) private readonly reports: Repository<Report>,
    private readonly notifications: NotificationsService,
  ) {}

  // ---------------------------------------------------------------- admin CRUD

  async list(me: string, query: TaskQueryDto) {
    const where: FindOptionsWhere<AdminTask> = {};

    if (query.overdue) {
      // "Overdue" and "done" cannot both be true.
      if (query.status === 'done') return [];
      where.status = query.status ?? Not('done');
      where.dueDate = LessThan(new Date());
    } else if (query.status) {
      where.status = query.status;
    }

    if (query.priority) where.priority = query.priority;
    if (query.type) where.type = query.type;
    if (query.assignedToMe) where.assignedToId = me;

    const rows = await this.tasks.find({
      where,
      relations: { assignedTo: true, createdBy: true, relatedUser: true, relatedReport: true },
      order: { dueDate: 'ASC', createdAt: 'DESC' },
    });
    return rows.map((t) => this.serialize(t));
  }

  async get(id: string) {
    return this.serialize(await this.findOne(id));
  }

  async create(me: string, dto: CreateAdminTaskDto) {
    const dueDate = this.parseDate(dto.dueDate, 'dueDate');
    const assignedToId = dto.assignedToId === undefined ? me : dto.assignedToId;
    if (assignedToId) await this.requireAdmin(assignedToId);
    if (dto.relatedReportId) await this.requireReport(dto.relatedReportId);
    if (dto.relatedUserId) await this.requireUser(dto.relatedUserId);

    const status: TaskStatus = dto.status ?? 'pending';
    if (status === 'done') {
      await this.assertCanClose({
        type: dto.type ?? 'manual',
        relatedReportId: dto.relatedReportId ?? null,
        relatedUserId: dto.relatedUserId ?? null,
      });
    }
    const task = this.tasks.create({
      title: dto.title.trim(),
      description: dto.description?.trim() ?? '',
      type: dto.type ?? 'manual',
      status,
      priority: dto.priority ?? 'medium',
      dueDate,
      completedAt: status === 'done' ? new Date() : null,
      createdById: me,
      assignedToId,
      relatedReportId: dto.relatedReportId ?? null,
      relatedUserId: dto.relatedUserId ?? null,
      isOverdue: false,
      dueSoonNotifiedAt: null,
      lastOverdueReminderAt: null,
    });
    const saved = await this.tasks.save(task);

    if (saved.status !== 'done') {
      await this.notifyTask(saved, 'task_assigned', saved.assignedToId ? [saved.assignedToId] : undefined, me);
    }
    return this.get(saved.id);
  }

  async update(me: string, id: string, dto: UpdateAdminTaskDto) {
    const task = await this.findOne(id);

    if (dto.title !== undefined) task.title = dto.title.trim();
    if (dto.description !== undefined) task.description = dto.description.trim();
    if (dto.type !== undefined) task.type = dto.type;
    if (dto.priority !== undefined) task.priority = dto.priority;

    const dueDate = dto.dueDate !== undefined ? this.parseDate(dto.dueDate, 'dueDate') : undefined;
    if (dueDate && dueDate.getTime() !== new Date(task.dueDate).getTime()) {
      task.dueDate = dueDate;
      // A new deadline gets fresh reminders.
      task.isOverdue = false;
      task.dueSoonNotifiedAt = null;
      task.lastOverdueReminderAt = null;
    }

    let assignedChanged = false;
    if (dto.assignedToId !== undefined) {
      if (dto.assignedToId !== null) await this.requireAdmin(dto.assignedToId);
      if (dto.assignedToId !== task.assignedToId) {
        task.assignedToId = dto.assignedToId;
        assignedChanged = true;
      }
    }

    if (dto.relatedReportId !== undefined) {
      if (dto.relatedReportId !== null) await this.requireReport(dto.relatedReportId);
      task.relatedReportId = dto.relatedReportId;
    }
    if (dto.relatedUserId !== undefined) {
      if (dto.relatedUserId !== null) await this.requireUser(dto.relatedUserId);
      task.relatedUserId = dto.relatedUserId;
    }

    if (dto.status !== undefined) {
      const wasDone = task.status === 'done';
      // Review tasks are only closed by resolving the report / block-review appeal itself,
      // so an admin cannot silence the reminders while the case is still open.
      if (dto.status === 'done' && !wasDone) await this.assertCanClose(task);
      task.status = dto.status;
      if (dto.status === 'done') {
        if (!wasDone) task.completedAt = new Date();
        task.isOverdue = false;
      } else {
        task.completedAt = null;
        if (wasDone) {
          // Reopened: give the reminders another chance.
          task.lastOverdueReminderAt = null;
          task.dueSoonNotifiedAt = null;
        }
      }
    }

    const saved = await this.tasks.save(task);

    if (assignedChanged && saved.assignedToId && saved.status !== 'done') {
      await this.notifyTask(saved, 'task_assigned', [saved.assignedToId], me);
    }
    return this.get(saved.id);
  }

  async markDone(id: string) {
    const task = await this.findOne(id);
    if (task.status !== 'done') {
      await this.assertCanClose(task);
      task.status = 'done';
      task.completedAt = new Date();
      task.isOverdue = false;
      await this.tasks.save(task);
    }
    return this.get(task.id);
  }

  async remove(id: string) {
    const task = await this.findOne(id);
    await this.tasks.delete(task.id);
    return { id: task.id, deleted: true };
  }

  async listAdmins() {
    const admins = await this.users.find({
      where: { role: 'admin' },
      order: { createdAt: 'ASC' },
    });
    return admins.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      avatarUrl: u.avatarUrl,
    }));
  }

  // ------------------------------------------------------------ automatic tasks

  // Called when a user submits a report. Creates a 24-hour review task, high priority for
  // serious categories, and notifies every admin. Safe to call more than once per report.
  async createFromReport(report: Report) {
    const existing = await this.tasks.findOne({
      where: { type: 'report_review', relatedReportId: report.id, status: Not('done') },
    });
    if (existing) return existing;

    const serious = isSeriousReportCategory(report.category);
    const dueDate = new Date(Date.now() + AUTO_TASK_LIFETIME_MS);
    const task = this.tasks.create({
      title: `Review report: ${report.category}`.slice(0, 150),
      description: `A "${report.category}" report was submitted.\n\n${report.note}`.slice(0, 2000),
      type: 'report_review',
      status: 'pending',
      priority: serious ? 'high' : 'medium',
      dueDate,
      completedAt: null,
      createdById: null,
      assignedToId: null,
      relatedReportId: report.id,
      relatedUserId: report.reportedUserId,
      isOverdue: false,
      dueSoonNotifiedAt: null,
      lastOverdueReminderAt: null,
    });
    const saved = await this.tasks.save(task);
    await this.notifyTask(saved, 'task_assigned');
    // A second, report-specific alert opens the full report (evidence + history) directly.
    await this.notifyReportReceived(report);
    return saved;
  }

  // Tells every admin that a new report arrived. The review task above still sends its own
  // "new task" alert and the scheduler sends due-soon / overdue reminders for it like any task.
  private async notifyReportReceived(report: Report) {
    try {
      const to = await this.adminIds();
      if (to.length === 0) return;
      const [reporter, accused] = await Promise.all([
        this.users.findOne({ where: { id: report.reporterId }, select: ['id', 'name', 'email'] }),
        this.users.findOne({ where: { id: report.reportedUserId }, select: ['id', 'name', 'email'] }),
      ]);
      const label = (u: User | null) => u?.name || u?.email || 'A user';
      const kind = report.itemType ? ` (${report.itemType})` : '';
      await this.notifications.notify({
        to,
        type: 'report_received',
        message: `New report received: ${report.category}${kind} — ${label(reporter)} reported ${label(accused)}`,
        link: `/admin/reports?report=${report.id}`,
        actorId: report.reporterId,
      });
    } catch (e) {
      // A notification problem must never stop the report task from being created.
      this.log.warn(`Could not send "report_received" notification: ${(e as Error).message}`);
    }
  }

  // Called when a faculty account signs in without being verified yet. Creates one
  // verification task per faculty member until an admin verifies them.
  async ensureFacultyVerificationTask(user: User) {
    if (user.role !== 'faculty' || user.isVerified) return null;

    const existing = await this.tasks.findOne({
      where: { type: 'faculty_verification', relatedUserId: user.id, status: Not('done') },
    });
    if (existing) return existing;

    const task = this.tasks.create({
      title: `Verify faculty account: ${user.name || user.email}`.slice(0, 150),
      description: `Faculty account ${user.email}${user.department ? ` (${user.department})` : ''} is waiting for admin verification.`,
      type: 'faculty_verification',
      status: 'pending',
      priority: 'medium',
      dueDate: new Date(Date.now() + AUTO_TASK_LIFETIME_MS),
      completedAt: null,
      createdById: null,
      assignedToId: null,
      relatedReportId: null,
      relatedUserId: user.id,
      isOverdue: false,
      dueSoonNotifiedAt: null,
      lastOverdueReminderAt: null,
    });
    const saved = await this.tasks.save(task);
    await this.notifyTask(saved, 'task_assigned');
    return saved;
  }

  // Called when a blocked user asks for their block to be reviewed. Creates one 24-hour
  // task (high priority) and notifies every admin; the scheduler keeps reminding them
  // about it like any other task until the appeal is unblocked or rejected.
  async createForBlockReview(user: User) {
    if (!user) return null;

    const existing = await this.tasks.findOne({
      where: { type: 'block_review', relatedUserId: user.id, status: Not('done') },
    });
    if (existing) return existing;

    const task = this.tasks.create({
      title: `Review block appeal: ${user.name || user.email}`.slice(0, 150),
      description:
        `Blocked user ${user.email} submitted a request to review their block. ` +
        'Open the Block Reviews page to see the linked report and either unblock or reject the appeal.' +
        (user.suspensionReason ? ` Reason recorded when blocked: ${user.suspensionReason}` : ''),
      type: 'block_review',
      status: 'pending',
      priority: 'high',
      dueDate: new Date(Date.now() + AUTO_TASK_LIFETIME_MS),
      completedAt: null,
      createdById: null,
      assignedToId: null,
      relatedReportId: null,
      relatedUserId: user.id,
      isOverdue: false,
      dueSoonNotifiedAt: null,
      lastOverdueReminderAt: null,
    });
    const saved = await this.tasks.save(task);
    await this.notifyTask(saved, 'task_assigned');
    return saved;
  }

  // Closing the loop: once a report is resolved or a faculty member is verified, any open
  // task that pointed at them is completed automatically.
  async completeForReport(reportId: string) {
    await this.tasks.update(
      { relatedReportId: reportId, status: Not('done') },
      { status: 'done', completedAt: new Date(), isOverdue: false },
    );
  }

  async completeForUser(userId: string, type: TaskType) {
    await this.tasks.update(
      { relatedUserId: userId, type, status: Not('done') },
      { status: 'done', completedAt: new Date(), isOverdue: false },
    );
  }

  // --------------------------------------------------------------- scheduler work

  // Finds tasks that are due within two hours or already past due, notifies the responsible
  // admin, and records what was sent so the next run does not repeat the same alert.
  async runReminderChecks(now = new Date()) {
    const dueSoonCutoff = new Date(now.getTime() + DUE_SOON_WINDOW_MS);

    const dueSoon = await this.tasks
      .createQueryBuilder('t')
      .where('t.status != :done', { done: 'done' })
      .andWhere('t.dueDate > :now', { now })
      .andWhere('t.dueDate <= :cutoff', { cutoff: dueSoonCutoff })
      .andWhere('t.dueSoonNotifiedAt IS NULL')
      .getMany();

    for (const task of dueSoon) {
      task.dueSoonNotifiedAt = now;
      await this.tasks.save(task);
      await this.notifyTask(task, 'task_due_soon');
    }

    const overdueCutoff = new Date(now.getTime() - OVERDUE_REPEAT_MS);
    const overdue = await this.tasks
      .createQueryBuilder('t')
      .where('t.status != :done', { done: 'done' })
      .andWhere('t.dueDate < :now', { now })
      .andWhere('(t.lastOverdueReminderAt IS NULL OR t.lastOverdueReminderAt <= :cutoff)', {
        cutoff: overdueCutoff,
      })
      .getMany();

    for (const task of overdue) {
      task.isOverdue = true;
      task.lastOverdueReminderAt = now;
      await this.tasks.save(task);
      await this.notifyTask(task, 'task_overdue');
    }

    return { dueSoon: dueSoon.length, overdue: overdue.length };
  }

  // --------------------------------------------------------------------- helpers

  private async findOne(id: string) {
    const task = await this.tasks.findOne({
      where: { id },
      relations: { assignedTo: true, createdBy: true, relatedUser: true, relatedReport: true },
    });
    if (!task) throw new NotFoundException('Task not found');
    return task;
  }

  private parseDate(value: string, field: string) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) throw new BadRequestException(`${field} must be a valid date`);
    return date;
  }

  // A report-review task cannot be checked off while its report is still open, and a
  // block-review task cannot be checked off while the appeal is still pending. Both are
  // completed automatically when the case itself is resolved.
  private async assertCanClose(task: {
    type: TaskType;
    relatedReportId: string | null;
    relatedUserId: string | null;
  }) {
    if (task.type === 'report_review' && task.relatedReportId) {
      const report = await this.reports.findOneBy({ id: task.relatedReportId });
      if (report) {
        const closed =
          report.validatedStatus === 'resolved' ||
          report.validatedStatus === 'dismissed' ||
          (report.validatedStatus === 'pending' &&
            ['dismissed', 'warned', 'blocked', 'resolved'].includes(report.status));
        if (!closed) {
          throw new BadRequestException(
            'Resolve the report before marking its review task as done',
          );
        }
      }
    }
    if (task.type === 'block_review' && task.relatedUserId) {
      const pending = await this.tasks.manager.getRepository(BlockReviewRequest).findOneBy({
        userId: task.relatedUserId,
        status: 'pending',
      });
      if (pending) {
        throw new BadRequestException(
          'Resolve the block review request on the Block Reviews page before closing this task',
        );
      }
    }
  }

  private async requireAdmin(userId: string) {
    const user = await this.users.findOneBy({ id: userId });
    if (!user) throw new NotFoundException('Assigned admin not found');
    if (user.role !== 'admin') throw new BadRequestException('Tasks can only be assigned to admins');
    return user;
  }

  private async requireReport(reportId: string) {
    const report = await this.reports.findOneBy({ id: reportId });
    if (!report) throw new NotFoundException('Related report not found');
    return report;
  }

  private async requireUser(userId: string) {
    const user = await this.users.findOneBy({ id: userId });
    if (!user) throw new NotFoundException('Related user not found');
    return user;
  }

  private async adminIds() {
    const admins = await this.users.find({ where: { role: 'admin' }, select: ['id'] });
    return admins.map((a) => a.id);
  }

  private async notifyTask(
    task: AdminTask,
    type: 'task_assigned' | 'task_due_soon' | 'task_overdue',
    recipients?: string[],
    actorId?: string | null,
  ) {
    try {
      const to = recipients ?? (task.assignedToId ? [task.assignedToId] : await this.adminIds());
      if (to.length === 0) return;
      await this.notifications.notify({
        to,
        type,
        message: `${TASK_NOTIFICATION_PREFIX[type]}: ${task.title}`,
        // Block appeals live on their own admin page; other tasks open on the Tasks board.
        link: task.type === 'block_review' ? '/admin/block-reviews' : `/admin/tasks?task=${task.id}`,
        actorId: actorId ?? (type === 'task_assigned' ? task.createdById : null),
      });
    } catch (e) {
      // A notification problem must never stop a task from being created or updated.
      this.log.warn(`Could not send "${type}" notification: ${(e as Error).message}`);
    }
  }

  private serialize(task: AdminTask) {
    const now = Date.now();
    return {
      id: task.id,
      title: task.title,
      description: task.description,
      type: task.type,
      status: task.status,
      priority: task.priority,
      dueDate: task.dueDate,
      completedAt: task.completedAt,
      createdAt: task.createdAt,
      createdById: task.createdById,
      assignedToId: task.assignedToId,
      assignedTo: this.userLite(task.assignedTo),
      createdBy: this.userLite(task.createdBy),
      relatedReportId: task.relatedReportId,
      relatedUserId: task.relatedUserId,
      relatedUser: this.userLite(task.relatedUser),
      relatedReport: task.relatedReport
        ? {
            id: task.relatedReport.id,
            reporterId: task.relatedReport.reporterId,
            reportedUserId: task.relatedReport.reportedUserId,
            category: task.relatedReport.category,
            note: task.relatedReport.note,
            status: task.relatedReport.status,
            adminNote: task.relatedReport.adminNote,
            createdAt: task.relatedReport.createdAt,
          }
        : null,
      // Derived on the fly too, so the board is right even between scheduler runs.
      isOverdue: task.status !== 'done' && new Date(task.dueDate).getTime() < now,
    };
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
    };
  }
}
