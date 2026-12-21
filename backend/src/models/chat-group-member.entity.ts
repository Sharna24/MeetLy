import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { ChatGroup } from './chat-group.entity';
import { User } from './user.entity';

// MODEL (M): one row = one person inside one group.
// The indexes have their own names on purpose (TypeORM would make up clashing names otherwise).
@Entity('chat_group_members')
@Index('IDX_group_members_group_user', ['groupId', 'userId'], { unique: true })
@Index('IDX_group_members_user', ['userId'])
export class ChatGroupMember {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  groupId: string;

  @ManyToOne(() => ChatGroup, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'groupId' })
  group: ChatGroup;

  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  // A new member does not see what was said before they joined.
  @CreateDateColumn({ type: 'timestamptz' })
  joinedAt: Date;

  // Messages from other people after this moment are "unread".
  @Column({ type: 'timestamptz', default: () => 'now()' })
  lastReadAt: Date;
}
