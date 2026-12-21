import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Report } from './report.entity';
import { User } from './user.entity';

// What kind of work this is. Reports and faculty sign-ups create their tasks automatically.
export const TASK_TYPES = ['manual', 'report_review', 'faculty_verification', 'block_review', 'other'] as const;
export type TaskType = (typeof TASK_TYPES)[number];

export const TASK_STATUSES = ['pending', 'in_progress', 'done'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_PRIORITIES = ['low', 'medium', 'high'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

// MODEL (M): one row = one piece of admin work ("Review Ahmed's harassment report").
@Entity('admin_tasks')
@Index(['status', 'dueDate'])
@Index(['assignedToId', 'status'])
@Index(['relatedReportId'])
@Index(['relatedUserId'])
export class AdminTask {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 150 })
  title: string;

  @Column({ type: 'text', default: '' })
  description: string;

  @Column({ type: 'varchar', length: 30, default: 'manual' })
  type: TaskType;

  @Column({ type: 'varchar', length: 20, default: 'pending' })
  status: TaskStatus;

  @Column({ type: 'varchar', length: 10, default: 'medium' })
  priority: TaskPriority;

  @Column({ type: 'timestamptz' })
  dueDate: Date;

  // null until the task is marked done.
  @Column({ type: 'timestamptz', nullable: true })
  completedAt: Date | null;

  // The admin who created the task. Auto-created tasks have no author.
  @Column({ type: 'uuid', nullable: true })
  createdById: string | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'createdById' })
  createdBy: User | null;

  // The admin responsible for the task. null means every admin can pick it up.
  @Column({ type: 'uuid', nullable: true })
  assignedToId: string | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'assignedToId' })
  assignedTo: User | null;

  // Optional links back to the thing that caused the task.
  @Column({ type: 'uuid', nullable: true })
  relatedReportId: string | null;

  @ManyToOne(() => Report, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'relatedReportId' })
  relatedReport: Report | null;

  @Column({ type: 'uuid', nullable: true })
  relatedUserId: string | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'relatedUserId' })
  relatedUser: User | null;

  // Set by the scheduler once the due date has passed. It is cleared when the task is done.
  @Column({ default: false })
  isOverdue: boolean;

  // These two columns stop the scheduler from sending the same reminder twice.
  @Column({ type: 'timestamptz', nullable: true })
  dueSoonNotifiedAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  lastOverdueReminderAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;
}
