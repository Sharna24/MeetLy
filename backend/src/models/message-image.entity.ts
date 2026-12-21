import { Column, Entity, JoinColumn, OneToOne, PrimaryColumn } from 'typeorm';
import { Message } from './message.entity';

// MODEL (M): the picture of a chat message (F9). It has its own table, so loading a conversation
// never loads pictures. A picture is fetched on its own from /chat/messages/:id/image.
@Entity('message_images')
export class MessageImage {
  @PrimaryColumn({ type: 'uuid' })
  messageId: string;

  // Unsending the message deletes its picture too.
  @OneToOne(() => Message, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'messageId' })
  message: Message;

  // The picture AFTER ImageService cleaned it: no EXIF, no GPS location, no camera details.
  @Column({ type: 'bytea' })
  image: Buffer;
}
