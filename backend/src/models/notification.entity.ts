import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { User } from './user.entity';

// What happened. The Notifications page and Admin Notification Bell pick an icon for each type.
export const USER_NOTIFICATION_TYPES = [
  'friend_request',
  'friend_accepted',
  'poke_received',
  'poke_accepted',
  'poke_rejected',
  'poke_counter',
  'poke_cancelled',
  'friend_post',
  'post_comment',
  'chat_message',
  'account_warning',
  'account_suspended',
  'report_outcome',
  'badge_request',
  'sos_alert',
] as const;
export type UserNotificationType = (typeof USER_NOTIFICATION_TYPES)[number];

export const ADMIN_NOTIFICATION_TYPES = [
  'task_assigned',
  'task_due_soon',
  'task_overdue',
  'report_received',
] as const;
export type AdminNotificationType = (typeof ADMIN_NOTIFICATION_TYPES)[number];

export const NOTIFICATION_TYPES = [
  ...USER_NOTIFICATION_TYPES,
  ...ADMIN_NOTIFICATION_TYPES,
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

const ADMIN_TYPE_SET = new Set<string>(ADMIN_NOTIFICATION_TYPES);
export const isAdminNotificationType = (type: string): type is AdminNotificationType =>
  ADMIN_TYPE_SET.has(type);

// MODEL (M): one row = one alert for one person ("Fatema sent you a friend request").
@Entity('notifications')
@Index(['userId', 'readAt'])
@Index(['userId', 'createdAt'])
export class Notification {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // The person who gets the alert.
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
  type: NotificationType;

  @Column({ type: 'varchar', length: 240 })
  message: string;

  // The page to open when the alert is clicked, like "/pokes".
  @Column({ type: 'varchar', length: 100 })
  link: string;

  // null = not read yet.
  @Column({ type: 'timestamptz', nullable: true })
  readAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;
}
