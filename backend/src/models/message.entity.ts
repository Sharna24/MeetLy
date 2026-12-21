import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { User } from './user.entity';

// MODEL (M): one row = one chat message from one friend to another.
@Entity('messages')
// The indexes get their own names on purpose: TypeORM sorts the column names when it makes up a name,
// so the first two would otherwise get the SAME name and the table could not be created.
@Index('IDX_messages_sender_receiver_time', ['senderId', 'receiverId', 'createdAt'])
@Index('IDX_messages_receiver_sender_time', ['receiverId', 'senderId', 'createdAt'])
@Index('IDX_messages_receiver_unread', ['receiverId', 'readAt'])
export class Message {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  senderId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'senderId' })
  sender: User;

  @Column({ type: 'uuid' })
  receiverId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'receiverId' })
  receiver: User;

  @Column({ type: 'text' })
  body: string;

  // true when the message has a picture (kept in message_images)
  @Column({ default: false })
  hasImage: boolean;

  // null = the receiver has not opened the chat yet. This becomes "Seen" for the sender.
  @Column({ type: 'timestamptz', nullable: true })
  readAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;
}
