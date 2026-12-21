import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../backend/src/common/guards/jwt-auth.guard';
import { AdminGuard } from '../../backend/src/common/guards/admin.guard';
import type { AuthRequest } from '../../backend/src/common/auth-request';
import { CreateBlockReviewDto } from '../../models/dtos/create-block-review.dto';
import { BlockReviewQueryDto } from '../../models/dtos/block-review-query.dto';
import { BlockReviewsService } from '../services/block-reviews.service';

// Public: a blocked user who cannot sign in submits their email to appeal the block.
@Controller('block-reviews')
export class BlockReviewsController {
  constructor(private readonly blockReviews: BlockReviewsService) {}

  @Post()
  create(@Body() dto: CreateBlockReviewDto) {
    return this.blockReviews.create(dto);
  }
}

// Admin: review block appeals, see the linked report, then unblock or reject.
@Controller('admin/block-reviews')
@UseGuards(JwtAuthGuard, AdminGuard)
export class AdminBlockReviewsController {
  constructor(private readonly blockReviews: BlockReviewsService) {}

  @Get()
  list(@Query() query: BlockReviewQueryDto) {
    return this.blockReviews.list(query);
  }

  @Get(':id')
  get(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.blockReviews.get(id);
  }

  @Patch(':id/unblock')
  unblock(@Req() req: AuthRequest, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.blockReviews.unblock(id, req.user.sub);
  }

  @Patch(':id/reject')
  reject(@Req() req: AuthRequest, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.blockReviews.reject(id, req.user.sub);
  }
}
