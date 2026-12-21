import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { CreateBadgeRequestDto } from '../../models/dtos/create-badge-request.dto';
import { BadgeCategory, BadgeRequest } from '../../models/entities/badge-request.entity';
import { User } from '../../models/entities/user.entity';
import { NotificationsService } from './notifications.service';

export interface ActiveUserRank {
  id: string;
  name: string | null;
  email: string;
  avatarUrl: string | null;
  department: string | null;
  role: string;
  badgeTitle: string | null;
  commentCount: number;
  chatCount: number;
  postCount: number;
  overallScore: number;
  hasPendingBadge: boolean;
}

const TOP_LIMIT = 5;

@Injectable()
export class BadgesService {
  private readonly log = new Logger('Badges');

  constructor(
    @InjectRepository(BadgeRequest) private readonly requests: Repository<BadgeRequest>,
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly dataSource: DataSource,
    private readonly notifications: NotificationsService,
  ) {}

  // ------------------------------------------------------------------ admin: activity & offers

  // Computes live activity counts from posts, post_comments, messages, and group_messages.
  async getMostActive() {
    const [commentRows, directChatRows, groupChatRows, postRows, allUsers, pendingRows, recentRows] =
      await Promise.all([
        this.dataSource.query<{ userId: string; n: string }[]>(
          `SELECT "authorId" AS "userId", COUNT(*)::text AS n FROM post_comments GROUP BY "authorId"`,
        ),
        this.dataSource.query<{ userId: string; n: string }[]>(
          `SELECT "senderId" AS "userId", COUNT(*)::text AS n FROM messages GROUP BY "senderId"`,
        ),
        this.dataSource.query<{ userId: string; n: string }[]>(
          `SELECT "senderId" AS "userId", COUNT(*)::text AS n FROM group_messages GROUP BY "senderId"`,
        ),
        this.dataSource.query<{ userId: string; n: string }[]>(
          `SELECT "authorId" AS "userId", COUNT(*)::text AS n FROM posts GROUP BY "authorId"`,
        ),
        this.users.find({
          where: { status: 'active' },
          select: ['id', 'name', 'email', 'avatarUrl', 'department', 'role', 'badgeTitle'],
        }),
        this.requests.find({
          where: { status: 'pending' },
          select: ['userId'],
        }),
        this.requests.find({
          relations: { user: true, awardedBy: true },
          order: { createdAt: 'DESC' },
          take: 25,
        }),
      ]);

    const comments = new Map(commentRows.map((r) => [r.userId, Number(r.n)]));
    const chats = new Map<string, number>();
    for (const r of directChatRows) chats.set(r.userId, (chats.get(r.userId) ?? 0) + Number(r.n));
    for (const r of groupChatRows) chats.set(r.userId, (chats.get(r.userId) ?? 0) + Number(r.n));
    const posts = new Map(postRows.map((r) => [r.userId, Number(r.n)]));
    const pendingUsers = new Set(pendingRows.map((r) => r.userId));

    const stats: ActiveUserRank[] = allUsers.map((u) => {
      const commentCount = comments.get(u.id) ?? 0;
      const chatCount = chats.get(u.id) ?? 0;
      const postCount = posts.get(u.id) ?? 0;
      return {
        id: u.id,
        name: u.name,
        email: u.email,
        avatarUrl: u.avatarUrl,
        department: u.department,
        role: u.role,
        badgeTitle: u.badgeTitle,
        commentCount,
        chatCount,
        postCount,
        overallScore: postCount * 3 + commentCount * 2 + chatCount,
        hasPendingBadge: pendingUsers.has(u.id),
      };
    });

    const rankBy = (metric: (s: ActiveUserRank) => number) =>
      [...stats]
        .filter((s) => metric(s) > 0)
        .sort((a, b) => metric(b) - metric(a) || (a.name || a.email).localeCompare(b.name || b.email))
        .slice(0, TOP_LIMIT);

    const rankings = {
      comment: rankBy((s) => s.commentCount),
      chat: rankBy((s) => s.chatCount),
      post: rankBy((s) => s.postCount),
      overall: rankBy((s) => s.overallScore),
    };

    const leaders = {
      comment: rankings.comment[0] ?? null,
      chat: rankings.chat[0] ?? null,
      post: rankings.post[0] ?? null,
      overall: rankings.overall[0] ?? null,
    };

    return {
      leaders,
      rankings,
      recentRequests: recentRows.map((r) => this.serialize(r)),
    };
  }

  async createRequest(adminId: string, dto: CreateBadgeRequestDto) {
    const title = dto.title.trim();
    if (!title) throw new BadRequestException('Badge title is required');
    const reason = dto.reason?.trim() || null;

    const target = await this.users.findOneBy({ id: dto.userId });
    if (!target) throw new NotFoundException('User not found');

    const duplicate = await this.requests.findOneBy({
      userId: target.id,
      title,
      status: 'pending',
    });
    if (duplicate) {
      throw new ConflictException(`This user already has a pending "${title}" badge request`);
    }

    const saved = await this.requests.save(
      this.requests.create({
        userId: target.id,
        awardedById: adminId,
        title,
        category: dto.category as BadgeCategory,
        reason,
        status: 'pending',
        respondedAt: null,
      }),
    );

    try {
      const note = reason ? ` — ${reason}` : '';
      await this.notifications.notify({
        to: [target.id],
        type: 'badge_request',
        message: `You were offered the "${title}" badge! Open your Profile to accept or decline.${note}`,
        link: '/profile',
        actorId: adminId,
      });
    } catch (e) {
      this.log.warn(`Could not send badge_request notification: ${(e as Error).message}`);
    }

    const full = await this.requests.findOne({
      where: { id: saved.id },
      relations: { user: true, awardedBy: true },
    });
    return this.serialize(full!);
  }

  // ------------------------------------------------------------------ user: accept / decline

  async listPendingForUser(userId: string) {
    const rows = await this.requests.find({
      where: { userId, status: 'pending' },
      relations: { awardedBy: true },
      order: { createdAt: 'DESC' },
    });
    return rows.map((r) => this.serialize(r));
  }

  async accept(userId: string, requestId: string) {
    const result = await this.dataSource.transaction(async (manager) => {
      const reqRepo = manager.getRepository(BadgeRequest);
      const userRepo = manager.getRepository(User);

      const req = await reqRepo.findOne({
        where: { id: requestId },
        relations: { awardedBy: true },
      });
      if (!req || req.userId !== userId) {
        throw new NotFoundException('Badge request not found');
      }
      if (req.status !== 'pending') {
        throw new ConflictException('This badge request has already been answered');
      }

      const user = await userRepo.findOneBy({ id: userId });
      if (!user) throw new NotFoundException('User not found');

      req.status = 'accepted';
      req.respondedAt = new Date();
      await reqRepo.save(req);

      user.badgeTitle = req.title;
      const savedUser = await userRepo.save(user);

      return { request: this.serialize(req), user: savedUser };
    });
    return result;
  }

  async decline(userId: string, requestId: string) {
    const req = await this.requests.findOne({
      where: { id: requestId },
      relations: { awardedBy: true },
    });
    if (!req || req.userId !== userId) {
      throw new NotFoundException('Badge request not found');
    }
    if (req.status !== 'pending') {
      throw new ConflictException('This badge request has already been answered');
    }

    req.status = 'declined';
    req.respondedAt = new Date();
    await this.requests.save(req);
    return { request: this.serialize(req) };
  }

  private serialize(r: BadgeRequest) {
    return {
      id: r.id,
      userId: r.userId,
      title: r.title,
      category: r.category,
      reason: r.reason,
      status: r.status,
      respondedAt: r.respondedAt,
      createdAt: r.createdAt,
      user: r.user
        ? { id: r.user.id, name: r.user.name, email: r.user.email, avatarUrl: r.user.avatarUrl }
        : null,
      awardedBy: r.awardedBy
        ? { id: r.awardedBy.id, name: r.awardedBy.name, email: r.awardedBy.email }
        : null,
    };
  }
}
