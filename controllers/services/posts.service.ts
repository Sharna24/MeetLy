import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { In, LessThan, Repository } from 'typeorm';
import { FEED_SIZE, INSTANT_HOURS } from '../../backend/src/config/posts.config';
import { CreatePostDto } from '../../models/dtos/create-post.dto';
import { Comment } from '../../models/entities/comment.entity';
import { PostLike } from '../../models/entities/post-like.entity';
import { Post } from '../../models/entities/post.entity';
import { User } from '../../models/entities/user.entity';
import { FriendsService, toPerson } from './friends.service';
import { ImageService } from './image.service';
import { NotificationsService } from './notifications.service';

// Posts and instants (R10), likes and comments (R17).
// Who sees a post: its author and the author's friends. Everyone else gets "Post not found",
// so nobody can even find out that a post exists.
@Injectable()
export class PostsService {
  private readonly log = new Logger('Posts');

  constructor(
    @InjectRepository(Post) private readonly posts: Repository<Post>,
    @InjectRepository(PostLike) private readonly likes: Repository<PostLike>,
    @InjectRepository(Comment) private readonly comments: Repository<Comment>,
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly friends: FriendsService,
    private readonly images: ImageService,
    private readonly notifications: NotificationsService,
  ) {}

  // ---------- R10: posts, instants and the friends feed ----------

  // A post needs text, a picture, or both. The picture is cleaned (EXIF and location removed)
  // BEFORE it is saved, so the original file never reaches the database.
  async create(me: string, dto: CreatePostDto, picture?: Buffer) {
    const body = dto.body?.trim() || null;
    if (!body && !picture) throw new BadRequestException('Write something or add a picture');
    const image = picture ? await this.images.clean(picture) : null;
    const kind = dto.kind ?? 'post';

    const saved = await this.posts.save(
      this.posts.create({
        authorId: me,
        kind,
        body,
        image,
        hasImage: image !== null,
        expiresAt: kind === 'instant' ? new Date(Date.now() + INSTANT_HOURS * 60 * 60 * 1000) : null,
      }),
    );
    await this.users.increment({ id: me }, 'postCount', 1); // the admin dashboard's activity score
    saved.author = await this.users.findOneByOrFail({ id: me });

    // Notify friends that this user shared a new post or instant (blocked pairs are already excluded).
    try {
      const friendIds = await this.friends.friendIds(me);
      if (friendIds.length > 0) {
        const who = saved.author.name || saved.author.email;
        const snippet = body ? `: "${body.slice(0, 80)}${body.length > 80 ? '…' : ''}"` : '';
        const label = kind === 'instant' ? 'instant' : 'post';
        await this.notifications.notify({
          to: friendIds,
          type: 'friend_post',
          message: `${who} shared a new ${label}${snippet}`,
          link: '/feed',
          actorId: me,
        });
      }
    } catch (e) {
      this.log.warn(`Could not send friend_post notification: ${(e as Error).message}`);
    }

    return this.view(saved, me, 0, false, 0);
  }

  // My posts and my friends' posts, newest first. Instants older than 24 hours and posts from
  // blocked accounts are left out. With authorId: only that person (me or one of my friends).
  async feed(me: string, authorId?: string) {
    const allowed = [me, ...(await this.friends.friendIds(me))];
    if (authorId && !allowed.includes(authorId)) {
      throw new ForbiddenException('You can only see the posts of your friends');
    }
    const rows = await this.posts
      .createQueryBuilder('p')
      .innerJoinAndSelect('p.author', 'a')
      .where('p.authorId IN (:...ids)', { ids: authorId ? [authorId] : allowed })
      .andWhere('a.status != :blocked', { blocked: 'blocked' })
      .andWhere('(p.expiresAt IS NULL OR p.expiresAt > now())')
      .orderBy('p.createdAt', 'DESC')
      .limit(FEED_SIZE)
      .getMany();
    return { posts: await this.withCounts(me, rows) };
  }

  // The cleaned picture of a post I may see.
  async image(me: string, id: string): Promise<Buffer> {
    await this.visiblePost(me, id);
    const row = await this.posts.findOne({ where: { id }, select: { id: true, image: true } });
    if (!row?.image) throw new NotFoundException('This post has no picture');
    return row.image;
  }

  // Only the author can delete a post. Its likes and comments go with it.
  async remove(me: string, id: string) {
    const result = await this.posts.delete({ id, authorId: me });
    if (!result.affected) throw new NotFoundException('Post not found');
    await this.users.decrement({ id: me }, 'postCount', 1);
    return { ok: true };
  }

  // Instants are already hidden after 24 hours; once an hour they are deleted for good, picture and all.
  @Cron(CronExpression.EVERY_HOUR)
  async deleteExpiredInstants() {
    await this.posts.delete({ expiresAt: LessThan(new Date()) });
  }

  // ---------- R17: likes and comments ----------

  // Liking twice is the same as liking once (the unique index ignores the second like).
  async like(me: string, id: string) {
    await this.visiblePost(me, id);
    await this.likes.createQueryBuilder().insert().into(PostLike).values({ postId: id, userId: me }).orIgnore().execute();
    return this.likeState(me, id);
  }

  async unlike(me: string, id: string) {
    await this.visiblePost(me, id);
    await this.likes.delete({ postId: id, userId: me });
    return this.likeState(me, id);
  }

  // Oldest first, like a conversation.
  async listComments(me: string, id: string) {
    const post = await this.visiblePost(me, id);
    const rows = await this.comments.find({
      where: { postId: id },
      relations: { author: true },
      order: { createdAt: 'ASC' },
    });
    return { comments: rows.map((c) => this.commentView(c, me, post.authorId)) };
  }

  async addComment(me: string, id: string, text: string) {
    const post = await this.visiblePost(me, id);
    const body = text.trim();
    if (!body) throw new BadRequestException('Write a comment first');
    const saved = await this.comments.save(this.comments.create({ postId: id, authorId: me, body }));
    await this.users.increment({ id: me }, 'commentCount', 1);
    saved.author = await this.users.findOneByOrFail({ id: me });

    // Notify the post owner when someone else comments on their post.
    if (post.authorId !== me) {
      try {
        const who = saved.author.name || saved.author.email;
        const snippet = body.length > 80 ? `${body.slice(0, 80)}…` : body;
        await this.notifications.notify({
          to: [post.authorId],
          type: 'post_comment',
          message: `${who} commented on your post: "${snippet}"`,
          link: '/feed',
          actorId: me,
        });
      } catch (e) {
        this.log.warn(`Could not send post_comment notification: ${(e as Error).message}`);
      }
    }

    return this.commentView(saved, me, post.authorId);
  }

  // The person who wrote the comment can delete it, and so can the owner of the post.
  async removeComment(me: string, postId: string, commentId: string) {
    const post = await this.visiblePost(me, postId);
    const comment = await this.comments.findOneBy({ id: commentId, postId });
    if (!comment) throw new NotFoundException('Comment not found');
    if (comment.authorId !== me && post.authorId !== me) {
      throw new ForbiddenException('Only the person who wrote it or the owner of the post can delete a comment');
    }
    await this.comments.delete(comment.id);
    await this.users.decrement({ id: comment.authorId }, 'commentCount', 1);
    return { ok: true };
  }

  // ---------- helpers ----------

  // A post I may see: mine or a friend's, not an expired instant, not from a blocked account.
  // Anything else looks exactly like a post that does not exist.
  private async visiblePost(me: string, id: string): Promise<Post> {
    const post = await this.posts.findOne({ where: { id }, relations: { author: true } });
    const notFound = new NotFoundException('Post not found');
    if (!post || post.author.status === 'blocked') throw notFound;
    if (post.expiresAt && post.expiresAt.getTime() <= Date.now()) throw notFound;
    if (post.authorId !== me && !(await this.friends.areFriends(me, post.authorId))) throw notFound;
    return post;
  }

  private async likeState(me: string, postId: string) {
    const [likeCount, liked] = await Promise.all([
      this.likes.countBy({ postId }),
      this.likes.existsBy({ postId, userId: me }),
    ]);
    return { liked, likeCount };
  }

  // Like and comment counts for a page of posts, in three queries whatever the page size.
  private async withCounts(me: string, rows: Post[]) {
    if (rows.length === 0) return [];
    const ids = rows.map((p) => p.id);
    const countBy = async (table: 'post_likes' | 'post_comments') => {
      const raw: { postId: string; n: string }[] = await this.posts.manager
        .createQueryBuilder()
        .select('x."postId"', 'postId')
        .addSelect('COUNT(*)', 'n')
        .from(table, 'x')
        .where('x."postId" IN (:...ids)', { ids })
        .groupBy('x."postId"')
        .getRawMany();
      return new Map(raw.map((r) => [r.postId, Number(r.n)]));
    };
    const [likeCounts, commentCounts, mine] = await Promise.all([
      countBy('post_likes'),
      countBy('post_comments'),
      this.likes.find({ where: { postId: In(ids), userId: me }, select: { postId: true } }),
    ]);
    const liked = new Set(mine.map((l) => l.postId));
    return rows.map((p) =>
      this.view(p, me, likeCounts.get(p.id) ?? 0, liked.has(p.id), commentCounts.get(p.id) ?? 0));
  }

  // What the browser gets for one post. Never the whole User row, and never the picture bytes.
  private view(p: Post, me: string, likeCount: number, likedByMe: boolean, commentCount: number) {
    return {
      id: p.id,
      kind: p.kind,
      body: p.body,
      imageUrl: p.hasImage ? `/posts/${p.id}/image` : null,
      createdAt: p.createdAt,
      expiresAt: p.expiresAt,
      author: toPerson(p.author),
      mine: p.authorId === me,
      likeCount,
      likedByMe,
      commentCount,
    };
  }

  private commentView(c: Comment, me: string, postOwnerId: string) {
    return {
      id: c.id,
      body: c.body,
      createdAt: c.createdAt,
      author: toPerson(c.author),
      mine: c.authorId === me,
      canDelete: c.authorId === me || postOwnerId === me,
    };
  }
}
