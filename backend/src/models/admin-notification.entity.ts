import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { AdminNotificationType } from './notification.entity';
import { User } from './user.entity';

// MODEL (M): one row = one admin-only alert stored separately from regular user notifications
// (task assignments, due-soon/overdue reminders, new reports received).
@Entity('admin_notifications')
@Index(['userId', 'readAt'])
@Index(['userId', 'createdAt'])
export class AdminNotification {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // The admin account that receives the alert.
  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  // The person who caused it (if their account is deleted later, this becomes null).
  @Column({ type: 'uuid', nullable: true })
  actorId: string | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'actorId' })
  actor: User | null;

  @Column({ type: 'varchar', length: 30 })
  type: AdminNotificationType;

  @Column({ type: 'varchar', length: 240 })
  message: string;

  // The admin page to open when the alert is clicked, like "/admin/tasks" or "/admin/reports?report=...".
  @Column({ type: 'varchar', length: 100 })
  link: string;

  // null = not read yet.
  @Column({ type: 'timestamptz', nullable: true })
  readAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;
}
