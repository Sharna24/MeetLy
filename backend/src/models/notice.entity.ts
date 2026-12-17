import {
  Column,
  CreateDateColumn,
  Entity,
  JoinTable,
  ManyToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { User } from './user.entity';

export interface NoticeAttachment {
  id: string;
  type: 'pdf' | 'link';
  name: string;
  url?: string;
}

// A notice written by an admin and shown to a chosen set of users.
@Entity('notices')
export class Notice {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 150 })
  title: string;

  @Column({ type: 'text' })
  body: string;

  @Column()
  createdById: string;

  // 'all' = every user, 'departments' = users in the chosen departments.
  // 'selected' is kept for notices created before audience targeting existed.
  @Column({ type: 'varchar', default: 'selected' })
  audienceType: 'all' | 'departments' | 'selected';

  @Column({ type: 'simple-json', nullable: true })
  audienceDepartments: string[] | null;

  // PDF files (stored on disk by id) and external links attached to the notice.
  @Column({ type: 'simple-json', nullable: true })
  attachments: NoticeAttachment[] | null;

  @ManyToMany(() => User)
  @JoinTable({
    name: 'notice_recipients',
    joinColumn: { name: 'noticeId', referencedColumnName: 'id' },
    inverseJoinColumn: { name: 'userId', referencedColumnName: 'id' },
  })
  recipients: User[];

  @CreateDateColumn()
  createdAt: Date;
}
