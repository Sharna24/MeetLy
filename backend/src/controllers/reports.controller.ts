import { Body, Controller, Post, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CreateReportDto } from '../dtos/create-report.dto';
import { ReportsService } from '../services/reports.service';
import type { AuthRequest } from '../common/auth-request';

@Controller('reports')
@UseGuards(JwtAuthGuard)
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Post()
  create(@Req() req: AuthRequest, @Body() dto: CreateReportDto) {
    return this.reports.create(req.user.sub, dto);
  }
}
