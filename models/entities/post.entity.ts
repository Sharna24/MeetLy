import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { PostKind } from '../../backend/src/config/posts.config';
import { User } from './user.entity';

// MODEL (M): one post, or one 24-hour instant (R10). Friends see it in their feed.
@Entity('posts')
@Index('IDX_posts_author_time', ['authorId', 'createdAt'])
export class Post {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  authorId: string;

  // Deleting a user deletes their posts too.
  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'authorId' })
  author: User;

  @Column({ type: 'varchar', default: 'post' })
  kind: PostKind;

  @Column({ type: 'text', nullable: true })
  body: string | null;

  // The picture AFTER ImageService cleaned it (no EXIF, no location). It is big, so it is never
  // loaded with the feed (select: false); the browser fetches it from /posts/:id/image instead.
  @Column({ type: 'bytea', nullable: true, select: false })
  image: Buffer | null;

  @Column({ default: false })
  hasImage: boolean;

  // Instants only: when it disappears. null = a normal post that stays.
  @Column({ type: 'timestamptz', nullable: true })
  expiresAt: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
