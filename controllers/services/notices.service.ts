import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { existsSync, mkdirSync, unlinkSync, writeFileSync } from 'fs';
import { join } from 'path';
import { randomUUID } from 'crypto';
import { Notice, NoticeAttachment } from '../../models/entities/notice.entity';
import { User } from '../../models/entities/user.entity';
import { CreateNoticeDto, NoticeAttachmentDto } from '../../models/dtos/create-notice.dto';
import { UPLOAD_ROOT } from '../../backend/src/common/storage';

export interface NoticeView {
  id: string;
  title: string;
  body: string;
  createdById: string;
  createdAt: Date;
  audienceType: 'all' | 'departments' | 'selected';
  departments: string[];
  attachments: NoticeAttachment[];
  recipientIds: string[];
  recipients: { id: string; name: string | null; email: string }[];
}

interface UploadedFileLike {
  buffer?: Buffer;
  originalname?: string;
  size?: number;
}

const MAX_PDF_BYTES = 10 * 1024 * 1024;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class NoticesService {
  // Same folder in dev (src/services) and after build (dist/services).
  private readonly uploadDir = join(UPLOAD_ROOT, 'notices');

  constructor(
    @InjectRepository(Notice) private noticesRepo: Repository<Notice>,
    @InjectRepository(User) private usersRepo: Repository<User>,
  ) {}

  private toView(notice: Notice): NoticeView {
    const recipients = (notice.recipients || []).map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
    }));
    return {
      id: notice.id,
      title: notice.title,
      body: notice.body,
      createdById: notice.createdById,
      createdAt: notice.createdAt,
      audienceType: notice.audienceType,
      departments: notice.audienceDepartments || [],
      attachments: notice.attachments || [],
      recipientIds: recipients.map((r) => r.id),
      recipients,
    };
  }

  // Works out who should receive a notice based on its audience settings.
  // Includes admin accounts too so an admin switching into the User App sees notices
  // targeted to everyone or to their own department.
  private async resolveAudience(dto: Pick<CreateNoticeDto, 'audienceType' | 'departments'>) {
    if (dto.audienceType === 'all') {
      const recipients = await this.usersRepo.find();
      if (recipients.length === 0) {
        throw new BadRequestException('There are no users to send this notice to');
      }
      return { recipients, departments: null as string[] | null };
    }

    const departments = [
      ...new Set((dto.departments || []).map((d) => d.trim()).filter(Boolean)),
    ];
    if (departments.length === 0) {
      throw new BadRequestException('Choose at least one department');
    }
    const recipients = await this.usersRepo.find({
      where: { department: In(departments) },
    });
    if (recipients.length === 0) {
      throw new BadRequestException('No users found in the selected departments');
    }
    return { recipients, departments };
  }

  private cleanContent(dto: Pick<CreateNoticeDto, 'title' | 'body'>) {
    const title = dto.title.trim();
    const body = dto.body.trim();
    if (!title || !body) {
      throw new BadRequestException('Title and message are required');
    }
    return { title, body };
  }

  // Checks attachments from the request and turns them into stored entries.
  private normalizeAttachments(items?: NoticeAttachmentDto[]): NoticeAttachment[] {
    if (!items || items.length === 0) return [];
    const result: NoticeAttachment[] = [];
    const seenPdfIds = new Set<string>();

    for (const item of items) {
      if (item.type === 'pdf') {
        const id = item.id?.trim();
        if (!id || !UUID_RE.test(id)) {
          throw new BadRequestException('Invalid PDF attachment. Please upload the file again.');
        }
        if (seenPdfIds.has(id)) continue;
        if (!existsSync(join(this.uploadDir, `${id}.pdf`))) {
          throw new BadRequestException('Uploaded PDF was not found. Please upload it again.');
        }
        seenPdfIds.add(id);
        result.push({ id, type: 'pdf', name: item.name?.trim() || 'Document.pdf' });
      } else {
        const url = item.url?.trim();
        if (!url) throw new BadRequestException('A link URL is required');
        let parsed: URL;
        try {
          parsed = new URL(url);
        } catch {
          throw new BadRequestException('Invalid link URL');
        }
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          throw new BadRequestException('Link must start with http:// or https://');
        }
        result.push({
          id: randomUUID(),
          type: 'link',
          name: item.name?.trim() || url,
          url,
        });
      }
    }
    return result;
  }

  private deletePdfFiles(attachments: NoticeAttachment[] | null | undefined) {
    for (const a of attachments || []) {
      if (a.type !== 'pdf' || !UUID_RE.test(a.id)) continue;
      try {
        unlinkSync(join(this.uploadDir, `${a.id}.pdf`));
      } catch {
        // File already gone; nothing to do.
      }
    }
  }

  // Stores an uploaded PDF buffer and returns the attachment entry to include in a notice.
  async registerUploadedPdf(file?: UploadedFileLike) {
    if (!file?.buffer || file.buffer.length === 0) {
      throw new BadRequestException('No file uploaded');
    }
    if (file.buffer.length > MAX_PDF_BYTES) {
      throw new BadRequestException('PDF must be 10 MB or smaller');
    }
    if (file.buffer.subarray(0, 5).toString() !== '%PDF-') {
      throw new BadRequestException('The uploaded file is not a valid PDF');
    }
    const original = (file.originalname || 'Document.pdf').trim() || 'Document.pdf';
    mkdirSync(this.uploadDir, { recursive: true });
    const id = randomUUID();
    writeFileSync(join(this.uploadDir, `${id}.pdf`), file.buffer);
    return {
      id,
      type: 'pdf' as const,
      name: original.toLowerCase().endsWith('.pdf') ? original : `${original}.pdf`,
      size: file.buffer.length,
    };
  }

  // Lets an admin or a recipient download a notice's PDF attachment.
  async getPdfAttachment(attachmentId: string, userId: string, isAdmin: boolean) {
    const notices = await this.noticesRepo.find({ relations: { recipients: true } });
    let notice: Notice | undefined;
    let attachment: NoticeAttachment | undefined;
    for (const n of notices) {
      const found = (n.attachments || []).find((a) => a.type === 'pdf' && a.id === attachmentId);
      if (found) {
        notice = n;
        attachment = found;
        break;
      }
    }
    if (!notice || !attachment) throw new NotFoundException('Attachment not found');
    if (!isAdmin && !notice.recipients.some((r) => r.id === userId)) {
      throw new NotFoundException('Attachment not found');
    }
    const path = join(this.uploadDir, `${attachmentId}.pdf`);
    if (!existsSync(path)) throw new NotFoundException('Attachment file not found');
    return { path, name: attachment.name };
  }

  async create(adminId: string, dto: CreateNoticeDto): Promise<NoticeView> {
    const { title, body } = this.cleanContent(dto);
    const { recipients, departments } = await this.resolveAudience(dto);
    const attachments = this.normalizeAttachments(dto.attachments);

    const notice = this.noticesRepo.create({
      title,
      body,
      createdById: adminId,
      audienceType: dto.audienceType,
      audienceDepartments: departments,
      attachments,
      recipients,
    });
    const saved = await this.noticesRepo.save(notice);
    return this.toView({ ...saved, recipients });
  }

  async update(noticeId: string, dto: CreateNoticeDto): Promise<NoticeView> {
    const notice = await this.noticesRepo.findOne({
      where: { id: noticeId },
      relations: { recipients: true },
    });
    if (!notice) throw new NotFoundException('Notice not found');

    const { title, body } = this.cleanContent(dto);
    const { recipients, departments } = await this.resolveAudience(dto);
    const attachments = this.normalizeAttachments(dto.attachments);

    // Remove PDF files that were detached during this edit (only after the DB update succeeds).
    const keptPdfIds = new Set(
      attachments.filter((a) => a.type === 'pdf').map((a) => a.id),
    );
    const removedPdfs = (notice.attachments || []).filter(
      (a) => a.type === 'pdf' && !keptPdfIds.has(a.id),
    );

    notice.title = title;
    notice.body = body;
    notice.audienceType = dto.audienceType;
    notice.audienceDepartments = departments;
    notice.attachments = attachments;
    notice.recipients = recipients;

    const saved = await this.noticesRepo.save(notice);
    this.deletePdfFiles(removedPdfs);
    return this.toView({ ...saved, recipients });
  }

  async remove(noticeId: string) {
    const notice = await this.noticesRepo.findOneBy({ id: noticeId });
    if (!notice) throw new NotFoundException('Notice not found');
    await this.noticesRepo.delete(noticeId);
    this.deletePdfFiles(notice.attachments);
    return { ok: true };
  }

  async listForAdmin(): Promise<NoticeView[]> {
    const notices = await this.noticesRepo.find({
      relations: { recipients: true },
      order: { createdAt: 'DESC' },
    });
    return notices.map((n) => this.toView(n));
  }

  async listForUser(userId: string): Promise<NoticeView[]> {
    const [direct, user] = await Promise.all([
      this.noticesRepo.find({
        where: { recipients: { id: userId } },
        relations: { recipients: true },
        order: { createdAt: 'DESC' },
      }),
      this.usersRepo.findOne({ where: { id: userId }, select: ['id', 'role', 'department'] }),
    ]);

    // Backwards compatibility for notices posted before admins were included in audiences:
    // an admin viewing the User App also sees earlier "all" notices and notices for their department.
    if (user?.role === 'admin') {
      const byId = new Map(direct.map((n) => [n.id, n]));
      const allNotices = await this.noticesRepo.find({
        where: [{ audienceType: 'all' }, { audienceType: 'departments' }],
        relations: { recipients: true },
        order: { createdAt: 'DESC' },
      });
      const dept = (user.department || '').trim();
      for (const n of allNotices) {
        if (byId.has(n.id)) continue;
        const matchesAll = n.audienceType === 'all';
        const matchesDept =
          n.audienceType === 'departments' &&
          Boolean(dept) &&
          (n.audienceDepartments || []).some((d) => d.trim() === dept);
        if (matchesAll || matchesDept) byId.set(n.id, n);
      }
      return [...byId.values()]
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .map((n) => this.toView(n));
    }

    return direct.map((n) => this.toView(n));
  }
}
