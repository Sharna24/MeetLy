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

  // Suspension details from moderation actions. suspendedAt is kept forever so the
  // report history can show "ever suspended and when"; suspendedUntil is the expiry time
  // (null for an indefinite block).
  @Column({ type: 'timestamptz', nullable: true })
  suspendedAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  suspendedUntil: Date | null;

  @Column({ type: 'varchar', nullable: true })
  suspensionReason: string | null;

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
