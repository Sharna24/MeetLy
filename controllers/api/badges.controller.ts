import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { AuthRequest } from '../../backend/src/common/auth-request';
import { AdminGuard } from '../../backend/src/common/guards/admin.guard';
import { JwtAuthGuard } from '../../backend/src/common/guards/jwt-auth.guard';
import { CreateBadgeRequestDto } from '../../models/dtos/create-badge-request.dto';
import { BadgesService } from '../services/badges.service';

// User endpoints: view pending badge offers and accept/decline them.
@Controller('badges')
@UseGuards(JwtAuthGuard)
export class BadgesController {
  constructor(private readonly badges: BadgesService) {}

  @Get('requests')
  listMine(@Req() req: AuthRequest) {
    return this.badges.listPendingForUser(req.user.sub);
  }

  @Post('requests/:id/accept')
  @HttpCode(200)
  accept(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.badges.accept(req.user.sub, id);
  }

  @Post('requests/:id/decline')
  @HttpCode(200)
  decline(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.badges.decline(req.user.sub, id);
  }
}

// Admin endpoints: see most active users per category (comment, chat, post, overall) and offer badges.
@Controller('admin/badges')
@UseGuards(JwtAuthGuard, AdminGuard)
export class AdminBadgesController {
  constructor(private readonly badges: BadgesService) {}

  @Get('activity')
  getActivity() {
    return this.badges.getMostActive();
  }

  @Post('requests')
  createRequest(@Req() req: AuthRequest, @Body() dto: CreateBadgeRequestDto) {
    return this.badges.createRequest(req.user.sub, dto);
  }
}
