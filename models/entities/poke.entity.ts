import {
  Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, UpdateDateColumn,
} from 'typeorm';
import { PokeStatus } from '../../backend/src/config/poke.config';
import { User } from './user.entity';

// MODEL (M): one poke = "let's hang out" with a reason (the motive), a day and a time.
//
// The time on the row is always the CURRENT proposal. If the friend suggests another time,
// the row is updated with the new time and `proposedById` becomes the friend. The turn is
// always with the person who did NOT make the current proposal.
@Entity('pokes')
@Index(['senderId', 'receiverId', 'status'])
@Index(['receiverId', 'status'])
export class Poke {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  senderId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'senderId' })
  sender: User;

  @Column()
  receiverId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'receiverId' })
  receiver: User;

  @Column({ type: 'varchar', length: 140 })
  motive: string; // "Lunch?", "Study together?"

  // The calendar day, as text: "2026-12-14".
  @Column({ type: 'date' })
  date: string;

  @Column({ type: 'int' })
  startMin: number; // minutes after midnight, like the routine

  @Column({ type: 'int' })
  endMin: number;

  // Who made the current proposal: the sender at first, then whoever suggested another time.
  @Column()
  proposedById: string;

  @Column({ type: 'varchar', default: 'pending' })
  status: PokeStatus;

  // How many times the time was changed.
  @Column({ type: 'int', default: 0 })
  round: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @Column({ type: 'timestamptz', nullable: true })
  respondedAt: Date | null;
}
