import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { Response } from 'express';
import { FileInterceptor } from '@nestjs/platform-express';
import { JwtAuthGuard } from '../../backend/src/common/guards/jwt-auth.guard';
import { AdminGuard } from '../../backend/src/common/guards/admin.guard';
import { CreateNoticeDto } from '../../models/dtos/create-notice.dto';
import { NoticesService } from '../services/notices.service';
import type { AuthRequest } from '../../backend/src/common/auth-request';

// User-facing noticeboard: only notices addressed to the logged-in user.
@Controller('notices')
@UseGuards(JwtAuthGuard)
export class NoticesController {
  constructor(private readonly notices: NoticesService) {}

  @Get()
  listMine(@Req() req: AuthRequest) {
    return this.notices.listForUser(req.user.sub);
  }

  // View or download a notice's PDF (only for recipients and admins).
  @Get('attachments/:id')
  async downloadAttachment(
    @Req() req: AuthRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query('download') download: string | undefined,
    @Res() res: Response,
  ) {
    const file = await this.notices.getPdfAttachment(id, req.user.sub, req.user.role === 'admin' && req.user.adm === true);
    const isDownload = download === '1' || download === 'true';
    const disposition = isDownload ? 'attachment' : 'inline';
    const safeName = file.name.replace(/[\r\n"\\]/g, '_').replace(/[^\x20-\x7E]/g, '_') || 'document.pdf';
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader(
      'Content-Disposition',
      `${disposition}; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(file.name)}`,
    );
    res.sendFile(file.path);
  }
}

// Admin noticeboard: list everything, create, edit and delete notices.
@Controller('admin/notices')
@UseGuards(JwtAuthGuard, AdminGuard)
export class AdminNoticesController {
  constructor(private readonly notices: NoticesService) {}

  @Get()
  listAll() {
    return this.notices.listForAdmin();
  }

  @Post()
  create(@Req() req: AuthRequest, @Body() dto: CreateNoticeDto) {
    return this.notices.create(req.user.sub, dto);
  }

  // Upload a PDF first, then send its id in the notice's attachments list.
  @Post('attachments')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024, files: 1 } }))
  uploadAttachment(@UploadedFile() file?: { buffer?: Buffer; originalname?: string; size?: number }) {
    if (!file) throw new BadRequestException('No file uploaded');
    return this.notices.registerUploadedPdf(file);
  }

  @Patch(':id')
  update(@Param('id', new ParseUUIDPipe()) id: string, @Body() dto: CreateNoticeDto) {
    return this.notices.update(id, dto);
  }

  @Delete(':id')
  remove(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.notices.remove(id);
  }
}
