import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { User } from './user.entity';

export const BADGE_CATEGORIES = ['comment', 'chat', 'post', 'overall', 'custom'] as const;
export type BadgeCategory = (typeof BADGE_CATEGORIES)[number];

export const BADGE_REQUEST_STATUSES = ['pending', 'accepted', 'declined'] as const;
export type BadgeRequestStatus = (typeof BADGE_REQUEST_STATUSES)[number];

// MODEL (M): one row = a badge offer sent by an admin to a user.
// When the user accepts it on their Profile page, users.badgeTitle is updated to request.title.
@Entity('badge_requests')
@Index(['userId', 'status', 'createdAt'])
@Index(['status', 'createdAt'])
export class BadgeRequest {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  @Column({ type: 'uuid', nullable: true })
  awardedById: string | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'awardedById' })
  awardedBy: User | null;

  @Column({ type: 'varchar', length: 80 })
  title: string;

  @Column({ type: 'varchar', length: 30, default: 'custom' })
  category: BadgeCategory;

  @Column({ type: 'varchar', length: 300, nullable: true })
  reason: string | null;

  @Column({ type: 'varchar', length: 20, default: 'pending' })
  status: BadgeRequestStatus;

  @Column({ type: 'timestamptz', nullable: true })
  respondedAt: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
