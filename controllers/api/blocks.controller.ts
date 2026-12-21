import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../backend/src/common/guards/jwt-auth.guard';
import { CreateBlockDto } from '../../models/dtos/create-block.dto';
import { BlocksService } from '../services/blocks.service';
import type { AuthRequest } from '../../backend/src/common/auth-request';

// User-side manual blocking. Always uses the logged-in user as the blocker.
@Controller('blocks')
@UseGuards(JwtAuthGuard)
export class BlocksController {
  constructor(private readonly blocks: BlocksService) {}

  // Settings -> Blocked users.
  @Get()
  list(@Req() req: AuthRequest) {
    return this.blocks.list(req.user.sub);
  }

  // Block the reported user from the "Do you also want to block...?" popup.
  @Post()
  @HttpCode(201)
  block(@Req() req: AuthRequest, @Body() dto: CreateBlockDto) {
    return this.blocks.block(req.user.sub, dto.userId);
  }

  // Unblock from Settings -> Blocked users.
  @Delete(':userId')
  unblock(@Req() req: AuthRequest, @Param('userId', ParseUUIDPipe) userId: string) {
    return this.blocks.unblock(req.user.sub, userId);
  }
}
