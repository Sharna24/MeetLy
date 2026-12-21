import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

// Optional directory metadata for faculty imported from official schedules or consultation sheets.
// Keyed by uppercase BRACU faculty initial (e.g. "MMM", "SHO").
@Entity('faculty_profiles')
export class FacultyProfile {
  @PrimaryColumn({ type: 'varchar', length: 20 })
  initial: string;

  @Column({ type: 'varchar', length: 120, nullable: true })
  name: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  designation: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  department: string | null;

  @Column({ type: 'varchar', length: 180, nullable: true })
  email: string | null;

  @Column({ type: 'varchar', length: 60, nullable: true })
  officeRoom: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  notes: string | null;

  @Column({ type: 'varchar', length: 30, default: 'bracu_pdf' })
  source: string;

  @UpdateDateColumn()
  updatedAt: Date;
}
