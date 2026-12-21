import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { DataSource, Repository } from 'typeorm';
import { EVIDENCE_UPLOAD_DIR } from '../../backend/src/common/storage';
import {
  EVIDENCE_CONTEXT_MESSAGES,
  EVIDENCE_RETENTION_DAYS,
  REPORT_RATE_LIMIT_COUNT,
  REPORT_RATE_LIMIT_WINDOW_MINUTES,
  REPORT_REASON_MAX,
} from '../../backend/src/config/report.config';
import { CreateReportDto } from '../../models/dtos/create-report.dto';
import { Comment } from '../../models/entities/comment.entity';
import { Message } from '../../models/entities/message.entity';
import { Poke } from '../../models/entities/poke.entity';
import { Post } from '../../models/entities/post.entity';
import { Report, ReportItemType, ReportValidatedStatus } from '../../models/entities/report.entity';
import { ReportEvidence } from '../../models/entities/report-evidence.entity';
import { User } from '../../models/entities/user.entity';
import { AdminTasksService } from './admin-tasks.service';
import { FriendsService } from './friends.service';

// One snapshot row before it is stored (reportId is attached inside the transaction).
interface EvidenceDraft {
  itemType: ReportItemType;
  originalItemId: string;
  senderId: string | null;
  receiverId: string | null;
  senderLabel: string | null;
  receiverLabel: string | null;
  textContent: string | null;
  imageUrl: string | null;
  evidenceImageFile: string | null;
  metadata: Record<string, unknown> | null;
  originalCreatedAt: Date;
  isContext: boolean;
  contextDirection: 'before' | 'after' | null;
  contextIndex: number | null;
}

// Status shown to admins. Legacy rows (resolved before validatedStatus existed) are mapped
// from the old `status` column so nothing disappears from the table.
export function effectiveReportStatus(report: Pick<Report, 'validatedStatus' | 'status'>): ReportValidatedStatus {
  if (report.validatedStatus && report.validatedStatus !== 'pending') return report.validatedStatus;
  if (report.status === 'dismissed') return 'dismissed';
  if (report.status === 'warned' || report.status === 'blocked' || report.status === 'resolved') return 'resolved';
  return 'pending';
}

@Injectable()
export class ReportsService {
  private readonly log = new Logger('Reports');

  constructor(
    @InjectRepository(Report) private reportsRepo: Repository<Report>,
    @InjectRepository(User) private usersRepo: Repository<User>,
    @InjectRepository(Message) private messagesRepo: Repository<Message>,
    @InjectRepository(Poke) private pokesRepo: Repository<Poke>,
    @InjectRepository(Post) private postsRepo: Repository<Post>,
    @InjectRepository(Comment) private commentsRepo: Repository<Comment>,
    private readonly dataSource: DataSource,
    private readonly tasks: AdminTasksService,
    private readonly friends: FriendsService,
  ) {}

  async create(reporterId: string, dto: CreateReportDto) {
    const reporter = await this.usersRepo.findOneBy({ id: reporterId });
    if (!reporter) throw new NotFoundException('User not found');

    // Spam brake: at most REPORT_RATE_LIMIT_COUNT reports per reporter in the rolling window.
    const since = new Date(Date.now() - REPORT_RATE_LIMIT_WINDOW_MINUTES * 60_000);
    const recent = await this.reportsRepo
      .createQueryBuilder('r')
      .where('r.reporterId = :reporterId AND r.createdAt > :since', { reporterId, since })
      .getCount();
    if (recent >= REPORT_RATE_LIMIT_COUNT) {
      throw new HttpException('You are submitting reports too quickly. Please wait a few minutes and try again.', HttpStatus.TOO_MANY_REQUESTS);
    }

    const hasItem = Boolean(dto.itemType || dto.itemId);
    if (hasItem) return this.createItemReport(reporter, dto);
    return this.createLegacyReport(reporter, dto);
  }

  // ------------------------------------------------------------------ item reports

  private async createItemReport(reporter: User, dto: CreateReportDto) {
    if (!dto.itemType || !dto.itemId) {
      throw new BadRequestException('itemType and itemId must be sent together');
    }

    const reason = (dto.reason ?? dto.note ?? '').trim();
    if (reason.length > REPORT_REASON_MAX) throw new BadRequestException(`Reason must be ${REPORT_REASON_MAX} characters or less`);
    if (dto.category === 'Other' && !reason) {
      throw new BadRequestException('Please describe the reason when choosing "Other"');
    }

    // The database is the source of truth: read the real item and snapshot it here.
    const captured = await this.captureItem(reporter, dto.itemType, dto.itemId);
    if (dto.reportedUserId && dto.reportedUserId !== captured.accusedId) {
      throw new BadRequestException('reportedUserId does not match the reported item');
    }

    // One report per reporter per item.
    const duplicate = await this.reportsRepo.findOneBy({
      reporterId: reporter.id,
      itemType: dto.itemType,
      itemId: dto.itemId,
    });
    if (duplicate) throw new ConflictException('You have already reported this item');

    // Report + evidence snapshot are created together or not at all.
    const saved = await this.dataSource.transaction(async (manager) => {
      const report = manager.create(Report, {
        reporterId: reporter.id,
        reportedUserId: captured.accusedId,
        category: dto.category,
        note: reason,
        status: 'open',
        validatedStatus: 'pending',
        adminNote: null,
        itemType: dto.itemType as ReportItemType,
        itemId: dto.itemId as string,
        actionTaken: null,
        resolvedAt: null,
      });
      const savedReport = await manager.save(report);

      const rows = captured.evidence.map((e) =>
        manager.create(ReportEvidence, { ...e, reportId: savedReport.id }),
      );
      await manager.save(rows);
      return savedReport;
    });

    // Every report creates a 24-hour admin review task (serious categories are high priority).
    try {
      await this.tasks.createFromReport(saved);
    } catch (e) {
      this.log.warn(`Could not create review task for report ${saved.id}: ${(e as Error).message}`);
    }

    const accused = await this.usersRepo.findOneBy({ id: captured.accusedId });
    return {
      ...saved,
      reason,
      accused: { id: captured.accusedId, name: accused?.name ?? null, email: accused?.email ?? null },
    };
  }

  private async captureItem(reporter: User, itemType: ReportItemType, itemId: string): Promise<{
    accusedId: string;
    evidence: EvidenceDraft[];
  }> {
    if (itemType === 'message') return this.captureMessage(reporter, itemId);
    if (itemType === 'poke') return this.capturePoke(reporter, itemId);
    if (itemType === 'post') return this.capturePost(reporter, itemId);
    if (itemType === 'comment') return this.captureComment(reporter, itemId);
    throw new BadRequestException('Unknown report item type');
  }

  // Chat message: the reported message plus up to 5 messages before and 5 after from
  // the same conversation, all marked as context.
  private async captureMessage(reporter: User, messageId: string) {
    const target = await this.messagesRepo.findOneBy({ id: messageId });
    if (!target) throw new NotFoundException('The reported message was not found');
    if (target.senderId !== reporter.id && target.receiverId !== reporter.id) {
      throw new ForbiddenException('You can only report messages you can see');
    }
    // Only the recipient can report a message: the sender is always the accused.
    if (target.senderId === reporter.id) throw new BadRequestException('You cannot report your own content');
    const accusedId = target.senderId;

    const [sender, receiver] = await Promise.all([
      this.usersRepo.findOneBy({ id: target.senderId }),
      this.usersRepo.findOneBy({ id: target.receiverId }),
    ]);
    const senderLabel = this.labelOf(sender);
    const receiverLabel = this.labelOf(receiver);

    const conv = '((m.senderId = :a AND m.receiverId = :b) OR (m.senderId = :b AND m.receiverId = :a))';
    const pair = { a: target.senderId, b: target.receiverId };

    const beforeRows = await this.messagesRepo
      .createQueryBuilder('m')
      .where(conv, pair)
      .andWhere('(m.createdAt < :t OR (m.createdAt = :t AND m.id < :id))', { t: target.createdAt, id: target.id })
      .orderBy('m.createdAt', 'DESC')
      .addOrderBy('m.id', 'DESC')
      .take(EVIDENCE_CONTEXT_MESSAGES)
      .getMany();
    beforeRows.reverse(); // oldest first

    const afterRows = await this.messagesRepo
      .createQueryBuilder('m')
      .where(conv, pair)
      .andWhere('(m.createdAt > :t OR (m.createdAt = :t AND m.id > :id))', { t: target.createdAt, id: target.id })
      .orderBy('m.createdAt', 'ASC')
      .addOrderBy('m.id', 'ASC')
      .take(EVIDENCE_CONTEXT_MESSAGES)
      .getMany();

    const draft = (m: Message, extra: Partial<EvidenceDraft>): EvidenceDraft => ({
      itemType: 'message',
      originalItemId: m.id,
      senderId: m.senderId,
      receiverId: m.receiverId,
      senderLabel,
      receiverLabel,
      textContent: m.body,
      imageUrl: null,
      evidenceImageFile: null,
      metadata: null,
      originalCreatedAt: m.createdAt,
      isContext: false,
      contextDirection: null,
      contextIndex: null,
      ...extra,
    });

    const evidence: EvidenceDraft[] = [
      // contextIndex 1 = closest neighbour, bigger = further away.
      ...beforeRows.map((m, i) => draft(m, { isContext: true, contextDirection: 'before', contextIndex: beforeRows.length - i })),
      draft(target, {}),
      ...afterRows.map((m, i) => draft(m, { isContext: true, contextDirection: 'after', contextIndex: i + 1 })),
    ];

    return { accusedId, evidence };
  }

  // Poke: one evidence row with the motive text and its day/time details.
  private async capturePoke(reporter: User, pokeId: string) {
    const poke = await this.pokesRepo.findOneBy({ id: pokeId });
    if (!poke) throw new NotFoundException('The reported poke was not found');
    if (poke.senderId !== reporter.id && poke.receiverId !== reporter.id) {
      throw new ForbiddenException('You can only report pokes you can see');
    }
    // Only the friend who received the poke can report it: the sender is the accused.
    if (poke.senderId === reporter.id) throw new BadRequestException('You cannot report your own content');
    const accusedId = poke.senderId;

    const [sender, receiver] = await Promise.all([
      this.usersRepo.findOneBy({ id: poke.senderId }),
      this.usersRepo.findOneBy({ id: poke.receiverId }),
    ]);

    const evidence: EvidenceDraft[] = [
      {
        itemType: 'poke',
        originalItemId: poke.id,
        senderId: poke.senderId,
        receiverId: poke.receiverId,
        senderLabel: this.labelOf(sender),
        receiverLabel: this.labelOf(receiver),
        textContent: poke.motive,
        imageUrl: null,
        evidenceImageFile: null,
        metadata: {
          motive: poke.motive,
          date: poke.date,
          startMin: poke.startMin,
          endMin: poke.endMin,
          status: poke.status,
          round: poke.round,
          proposedById: poke.proposedById,
        },
        originalCreatedAt: poke.createdAt,
        isContext: false,
        contextDirection: null,
        contextIndex: null,
      },
    ];
    return { accusedId, evidence };
  }

  // Post or 24-hour instant: only a friend who can see it in the feed may report it, and
  // never its own author. The evidence row keeps the text and a private copy of the picture.
  private async capturePost(reporter: User, postId: string) {
    const post = await this.postsRepo
      .createQueryBuilder('p')
      .leftJoinAndSelect('p.author', 'a')
      .addSelect('p.image')
      .where('p.id = :postId', { postId })
      .getOne();
    const notFound = new NotFoundException('The reported post was not found');
    if (!post) throw notFound;
    if (post.authorId === reporter.id) throw new BadRequestException('You cannot report your own content');
    if (post.author?.status === 'blocked') throw notFound;
    if (post.expiresAt && post.expiresAt.getTime() <= Date.now()) throw notFound;
    // Friends only, and a block on either side hides the post from the feed (areFriends is false).
    if (!(await this.friends.areFriends(reporter.id, post.authorId))) {
      throw new ForbiddenException('You can only report posts you can see');
    }

    // Copy the picture out of the post row so editing/deleting the post cannot affect it.
    let evidenceImageFile: string | null = null;
    if (post.hasImage && post.image) {
      try {
        mkdirSync(EVIDENCE_UPLOAD_DIR, { recursive: true });
        const file = `${randomUUID()}.jpg`;
        writeFileSync(join(EVIDENCE_UPLOAD_DIR, file), post.image);
        evidenceImageFile = file;
      } catch (e) {
        this.log.warn(`Could not copy the image of post ${post.id} into evidence storage: ${(e as Error).message}`);
      }
    }

    const evidence: EvidenceDraft[] = [
      {
        itemType: 'post',
        originalItemId: post.id,
        senderId: post.authorId,
        receiverId: null,
        senderLabel: this.labelOf(post.author ?? null),
        receiverLabel: null,
        textContent: post.body,
        imageUrl: post.hasImage ? `/posts/${post.id}/image` : null,
        evidenceImageFile,
        metadata: {
          kind: post.kind,
          hasImage: post.hasImage,
          expiresAt: post.expiresAt ? post.expiresAt.toISOString() : null,
        },
        originalCreatedAt: post.createdAt,
        isContext: false,
        contextDirection: null,
        contextIndex: null,
      },
    ];
    return { accusedId: post.authorId, evidence };
  }

  // Comment on a post: the post owner and anyone who can see the post in the feed may report
  // it. It is always against the comment's writer, who cannot report their own comment.
  private async captureComment(reporter: User, commentId: string) {
    const comment = await this.commentsRepo.findOne({
      where: { id: commentId },
      relations: { author: true, post: { author: true } },
    });
    const notFound = new NotFoundException('The reported comment was not found');
    if (!comment?.post) throw notFound;
    if (comment.authorId === reporter.id) throw new BadRequestException('You cannot report your own content');

    const post = comment.post;
    if (post.author?.status === 'blocked') throw notFound;
    if (post.expiresAt && post.expiresAt.getTime() <= Date.now()) throw notFound;
    // The post owner sees comments on their own post; everyone else must be a friend of the
    // author (and not blocked either way) to see the post the comment belongs to.
    if (post.authorId !== reporter.id && !(await this.friends.areFriends(reporter.id, post.authorId))) {
      throw new ForbiddenException('You can only report comments you can see');
    }

    const postAuthorLabel = this.labelOf(post.author ?? null);
    const evidence: EvidenceDraft[] = [
      {
        itemType: 'comment',
        originalItemId: comment.id,
        senderId: comment.authorId,
        receiverId: post.authorId,
        senderLabel: this.labelOf(comment.author ?? null),
        receiverLabel: postAuthorLabel,
        textContent: comment.body,
        imageUrl: null,
        evidenceImageFile: null,
        metadata: {
          postId: post.id,
          postKind: post.kind,
          postAuthorId: post.authorId,
          postAuthorLabel,
        },
        originalCreatedAt: comment.createdAt,
        isContext: false,
        contextDirection: null,
        contextIndex: null,
      },
    ];
    return { accusedId: comment.authorId, evidence };
  }

  // --------------------------------------------------------------- legacy user reports

  // Original flow (still used by older clients / existing tests): report a user with a note.
  private async createLegacyReport(reporter: User, dto: CreateReportDto) {
    if (!dto.reportedUserId) throw new BadRequestException('reportedUserId is required');
    if (dto.reportedUserId === reporter.id) throw new BadRequestException('You cannot report yourself');

    const target = await this.usersRepo.findOneBy({ id: dto.reportedUserId });
    if (!target) throw new NotFoundException('User not found');

    const category = dto.category.trim();
    const note = (dto.note ?? dto.reason ?? '').trim();
    if (!category || !note) throw new BadRequestException('Category and details are required');

    const duplicate = await this.reportsRepo.findOneBy({
      reporterId: reporter.id,
      reportedUserId: dto.reportedUserId,
      status: 'open',
    });
    if (duplicate) throw new ConflictException('You already have an open report for this user');

    const saved = await this.reportsRepo.save(
      this.reportsRepo.create({
        reporterId: reporter.id,
        reportedUserId: dto.reportedUserId,
        category,
        note,
        status: 'open',
        validatedStatus: 'pending',
        adminNote: null,
        itemType: null,
        itemId: null,
        actionTaken: null,
        resolvedAt: null,
      }),
    );

    try {
      await this.tasks.createFromReport(saved);
    } catch (e) {
      this.log.warn(`Could not create review task for report ${saved.id}: ${(e as Error).message}`);
    }
    return { ...saved, accused: { id: target.id, name: target.name, email: target.email } };
  }

  // --------------------------------------------------------------------------- helpers

  private labelOf(user: User | null): string | null {
    if (!user) return null;
    return user.name || user.email;
  }
}

// Exported so the cleanup scheduler uses the exact same retention number.
export const EVIDENCE_RETENTION = EVIDENCE_RETENTION_DAYS;
