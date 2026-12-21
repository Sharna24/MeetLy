import {
  Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query, Req, Res, UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { AdminGuard } from '../../backend/src/common/guards/admin.guard';
import { JwtAuthGuard } from '../../backend/src/common/guards/jwt-auth.guard';
import { AdminReportQueryDto } from '../../models/dtos/admin-report-query.dto';
import { ReportActionDto } from '../../models/dtos/report-action.dto';
import { AdminReportsService } from '../services/admin-reports.service';
import type { AuthRequest } from '../../backend/src/common/auth-request';

// Admin moderation endpoints. Every route requires a logged-in admin; each view/action is
// written to the audit log by the service.
@Controller('admin/reports')
@UseGuards(JwtAuthGuard, AdminGuard)
export class AdminReportsController {
  constructor(private readonly adminReports: AdminReportsService) {}

  // Table with filters (status, category, item type) and date sorting.
  @Get()
  list(@Query() query: AdminReportQueryDto) {
    return this.adminReports.list(query);
  }

  // Admin-only evidence image (copied into the evidence folder at report time).
  @Get('evidence-image/:file')
  async evidenceImage(@Req() req: AuthRequest, @Param('file') file: string, @Res() res: Response) {
    const image = await this.adminReports.getEvidenceImage(req.user.sub, file);
    res.setHeader('Cache-Control', 'private, no-store');
    res.sendFile(image.path);
  }

  // Full report popup: evidence snapshot, context, accused history and severity.
  @Get(':id')
  detail(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.adminReports.getDetail(req.user.sub, id);
  }

  // Dismiss / Warn / Suspend / Mark resolved. Requires an admin note.
  @Patch(':id/action')
  action(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReportActionDto) {
    return this.adminReports.applyAction(req.user.sub, id, dto);
  }
}
