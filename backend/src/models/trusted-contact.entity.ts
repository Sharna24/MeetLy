import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { User } from './user.entity';

@Entity('trusted_contacts')
@Unique(['userId', 'trustedUserId'])
export class TrustedContact {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // The person who chose a trusted friend.
  @Column('uuid')
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  // The trusted friend.
  @Column('uuid')
  trustedUserId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'trustedUserId' })
  trustedUser: User;

  @CreateDateColumn()
  createdAt: Date;
}