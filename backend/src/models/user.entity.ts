import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

export type UserRole = 'student' | 'faculty' | 'admin';

// MODEL (M): one row in the "users" table.
@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true })
  email: string;

  @Column({ type: 'varchar', nullable: true })
  googleId: string | null;

  @Column({ type: 'varchar', nullable: true })
  name: string | null;

  @Column({ type: 'varchar', nullable: true })
  avatarUrl: string | null;

  // Optional. Shown only to a user's trusted friends during an SOS alert.
  @Column({ type: 'varchar', length: 20, nullable: true })
  phone: string | null;

  @Column({ type: 'varchar', default: 'student' })
  role: UserRole;

  // Students are verified automatically; faculty wait for an admin to verify them.
  @Column({ default: true })
  isVerified: boolean;

  @Column({ type: 'varchar', nullable: true })
  department: string | null;

  // Student ID for students, faculty initial for faculty.
  @Column({ type: 'varchar', nullable: true })
  studentId: string | null;

  // Office / desk room number for faculty (e.g. "04F-12A").
  @Column({ type: 'varchar', length: 30, nullable: true })
  officeRoom: string | null;

  @Column({ type: 'varchar', length: 280, nullable: true })
  bio: string | null;

  @Column({ default: false })
  profileComplete: boolean;


  @Column({ type: 'varchar', default: 'active' })
  status: string; // 'active' | 'blocked'

  @Column({ default: 0 })
  warningCount: number;

  @Column({ default: 0 })
  blockCount: number;

  @Column({ type: 'varchar', nullable: true })
  badgeTitle: string | null;

  @Column({ type: 'simple-json', nullable: true })
  warnings: { message: string; category: string; date: string }[] | null;

  @Column({ default: 0 })
  postCount: number;

  @Column({ default: 0 })
  commentCount: number;

  @Column({ default: 0 })
  pokeCount: number;

  @Column({ default: 0 })
  loginCount: number;

  @Column({ type: 'timestamp', nullable: true })
  lastLoginAt: Date | null;

  // User-controlled privacy setting: hides free slots and blocks incoming pokes.
  // Unlike a block/suspension, the account stays active and admins can still see it.
  @Column({ default: false })
  ghostMode: boolean;

  @CreateDateColumn()
  createdAt: Date;
}
