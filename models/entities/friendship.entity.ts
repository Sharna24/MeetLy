import {
  Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn,
} from 'typeorm';
import { User } from './user.entity';

export type FriendshipStatus = 'pending' | 'accepted';

// MODEL (M): one row = one friend request, or (once accepted) one friendship.
// The person who sent the request is the "requester", the person who got it is the "addressee".
// A declined or cancelled request is simply deleted, so the two people can try again later.
@Entity('friendships')
@Index(['requesterId', 'addresseeId'], { unique: true })
@Index(['addresseeId', 'status'])
export class Friendship {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  requesterId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'requesterId' })
  requester: User;

  @Column()
  addresseeId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'addresseeId' })
  addressee: User;

  @Column({ type: 'varchar', default: 'pending' })
  status: FriendshipStatus;

  @CreateDateColumn()
  createdAt: Date;

  // When the request was accepted (null while pending).
  @Column({ type: 'timestamptz', nullable: true })
  acceptedAt: Date | null;
}