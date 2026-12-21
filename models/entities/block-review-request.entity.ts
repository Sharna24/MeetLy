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

export const BLOCK_REVIEW_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type BlockReviewStatus = (typeof BLOCK_REVIEW_STATUSES)[number];

// MODEL (M): one row = one appeal from a blocked user asking an admin to review the block.
@Entity('block_review_requests')
@Index(['userId', 'createdAt'])
@Index(['status', 'createdAt'])
export class BlockReviewRequest {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // The blocked account this appeal belongs to.
  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  // The email the user typed in the appeal form. Always stored lower-cased.
  @Column({ type: 'varchar', length: 255 })
  email: string;

  // The report (if any) that caused the block. Shown to the admin in the review popup.
  @Column({ type: 'uuid', nullable: true })
  reportId: string | null;

  @ManyToOne(() => Report, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'reportId' })
  report: Report | null;

  @Column({ type: 'varchar', length: 20, default: 'pending' })
  status: BlockReviewStatus;

  @Column({ type: 'timestamptz', nullable: true })
  reviewedAt: Date | null;

  @Column({ type: 'uuid', nullable: true })
  reviewedById: string | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'reviewedById' })
  reviewedBy: User | null;

  @CreateDateColumn()
  createdAt: Date;
}
