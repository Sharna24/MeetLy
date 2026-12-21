import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Report, ReportItemType } from './report.entity';

// MODEL (M): one immutable snapshot row captured by the server when a report is submitted.
// The original message/poke/post can be edited or deleted later; these rows stay untouched.
// Chat reports store the reported message (isContext = false) plus up to 5 messages before
// and 5 after it (isContext = true, marked with contextDirection/contextIndex).
@Entity('report_evidence')
@Index(['reportId', 'isContext', 'originalCreatedAt'])
@Index(['evidenceImageFile'])
export class ReportEvidence {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  reportId: string;

  @ManyToOne(() => Report, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'reportId' })
  report: Report;

  @Column({ type: 'varchar', length: 20 })
  itemType: ReportItemType;

  // The id of the original message / poke / post.
  @Column()
  originalItemId: string;

  @Column({ type: 'uuid', nullable: true })
  senderId: string | null;

  @Column({ type: 'uuid', nullable: true })
  receiverId: string | null;

  // Display labels captured at report time (name or email).
  @Column({ type: 'varchar', nullable: true })
  senderLabel: string | null;

  @Column({ type: 'varchar', nullable: true })
  receiverLabel: string | null;

  // Message body / poke motive / post text.
  @Column({ type: 'text', nullable: true })
  textContent: string | null;

  // Original image URL (for posts).
  @Column({ type: 'varchar', nullable: true })
  imageUrl: string | null;

  // File name of the copied image inside backend/uploads/evidence.
  @Column({ type: 'varchar', nullable: true })
  evidenceImageFile: string | null;

  // Extra structured details (for example poke day/time).
  @Column({ type: 'simple-json', nullable: true })
  metadata: Record<string, unknown> | null;

  // Timestamp of the original record (before it was captured).
  @Column({ type: 'timestamptz' })
  originalCreatedAt: Date;

  // When the server copied this snapshot.
  @CreateDateColumn({ type: 'timestamptz' })
  capturedAt: Date;

  @Column({ default: false })
  isContext: boolean;

  @Column({ type: 'varchar', length: 10, nullable: true })
  contextDirection: 'before' | 'after' | null;

  // 1 = closest to the reported item, 2 = next one out, ...
  @Column({ type: 'int', nullable: true })
  contextIndex: number | null;
}
