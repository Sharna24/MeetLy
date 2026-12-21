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

// MODEL (M): append-only audit trail. Every time an admin opens the full report
// (evidence view) or applies an action, one row is written here.
@Entity('admin_audit_logs')
@Index(['reportId', 'createdAt'])
@Index(['adminId', 'createdAt'])
export class AdminAuditLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', nullable: true })
  adminId: string | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'adminId' })
  admin: User | null;

  @Column({ type: 'uuid', nullable: true })
  reportId: string | null;

  @ManyToOne(() => Report, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'reportId' })
  report: Report | null;

  // 'view_evidence' | 'view_evidence_image' | 'dismiss' | 'warn' | 'suspend' | 'mark_resolved'
  @Column({ type: 'varchar', length: 60 })
  action: string;

  @Column({ type: 'text', nullable: true })
  details: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
