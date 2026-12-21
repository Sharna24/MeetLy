import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

// The fixed list shown in the Report popup.
export const REPORT_CATEGORIES = [
  'Harassment',
  'Sexual offence',
  'Violence or threats',
  'Hate speech',
  'Spam',
  'Fake account',
  'Other',
] as const;
export type ReportCategory = (typeof REPORT_CATEGORIES)[number];

// What was reported. Older user-level reports have no item type (null).
export const REPORT_ITEM_TYPES = ['message', 'poke', 'post', 'comment'] as const;
export type ReportItemType = (typeof REPORT_ITEM_TYPES)[number];

// Workflow status shown in the admin reports table.
export const REPORT_VALIDATED_STATUSES = ['pending', 'reviewed', 'resolved', 'dismissed'] as const;
export type ReportValidatedStatus = (typeof REPORT_VALIDATED_STATUSES)[number];

// The moderation action that closed the report.
export const REPORT_ACTIONS = ['dismissed', 'warned', 'suspended', 'resolved'] as const;
export type ReportAction = (typeof REPORT_ACTIONS)[number];

@Entity('reports')
@Index(['validatedStatus', 'createdAt'])
@Index(['reporterId', 'itemType', 'itemId'])
export class Report {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // Kept as varchar for backwards compatibility with the original reports table.
  @Column()
  reporterId: string;

  @Column()
  reportedUserId: string;

  @Column()
  category: string;

  // Reason / description written by the reporter ('' when not required).
  @Column({ type: 'text' })
  note: string;

  // Legacy lifecycle column: 'open' | 'dismissed' | 'warned' | 'blocked' | 'resolved'.
  // Kept in sync so older features (block review appeals, dashboard) keep working.
  @Column({ type: 'varchar', default: 'open' })
  status: string;

  // New moderation workflow status: 'pending' | 'reviewed' | 'resolved' | 'dismissed'.
  @Column({ type: 'varchar', default: 'pending' })
  validatedStatus: ReportValidatedStatus;

  @Column({ type: 'text', nullable: true })
  adminNote: string | null;

  // Reported item. The client sends only these ids; the server snapshots the real record.
  @Column({ type: 'varchar', length: 20, nullable: true })
  itemType: ReportItemType | null;

  @Column({ type: 'varchar', nullable: true })
  itemId: string | null;

  // Moderation outcome, if any.
  @Column({ type: 'varchar', length: 20, nullable: true })
  actionTaken: ReportAction | null;

  // When the report was closed. Evidence is deleted 90 days after this time.
  @Column({ type: 'timestamptz', nullable: true })
  resolvedAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;
}
