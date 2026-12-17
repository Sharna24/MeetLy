 import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('reports')
export class Report {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  reporterId: string;

  @Column()
  reportedUserId: string;

  @Column()
  category: string;

  @Column({ type: 'text' })
  note: string;

  @Column({ type: 'varchar', default: 'open' })
  status: string; // 'open' | 'dismissed' | 'warned' | 'blocked'

  @Column({ type: 'text', nullable: true })
  adminNote: string | null;

  @CreateDateColumn()
  createdAt: Date;
}