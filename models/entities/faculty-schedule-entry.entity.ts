import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { Day, EntryType } from '../../backend/src/config/routine.config';

// One imported class, lab, or consultation slot for a faculty initial (no Meetly login required).
@Entity('faculty_schedule_entries')
@Index(['semester', 'initial', 'dayOfWeek'])
export class FacultyScheduleEntry {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 40 })
  semester: string; // e.g. "FALL 2026"

  @Column({ type: 'varchar', length: 20 })
  initial: string; // uppercase faculty initial, e.g. "MMM"

  @Column({ type: 'varchar', length: 20 })
  courseCode: string; // e.g. "CSE425" or "CONSULTATION"

  @Column({ type: 'varchar', length: 20, nullable: true })
  section: string | null;

  @Column({ type: 'varchar', length: 30, nullable: true })
  room: string | null;

  @Column({ type: 'varchar', length: 20, default: 'class' })
  type: EntryType;

  @Column({ type: 'varchar', length: 3 })
  dayOfWeek: Day;

  @Column({ type: 'int' })
  startMin: number;

  @Column({ type: 'int' })
  endMin: number;

  @Column({ type: 'varchar', length: 30, default: 'bracu_pdf' })
  source: string; // 'bracu_pdf' | 'cse_consultation'

  @CreateDateColumn()
  createdAt: Date;
}
