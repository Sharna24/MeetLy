import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../backend/src/common/guards/jwt-auth.guard';
import { TogetherQueryDto } from '../../models/dtos/together-query.dto';
import { AvailabilityService } from '../services/availability.service';

// CONTROLLER (C): every route needs a login, and always uses req.user.sub (the logged-in user).
@UseGuards(JwtAuthGuard)
@Controller('availability')
export class AvailabilityController {
  constructor(private readonly availability: AvailabilityService) {}

  // Home page: which friends are free right now?
  @Get('now')
  now(@Req() req: any) {
    return this.availability.freeNow(req.user.sub);
  }

  // "Find a time together": when are me and these friends all free on this day?
  @Get('together')
  together(@Req() req: any, @Query() query: TogetherQueryDto) {
    return this.availability.together(req.user.sub, query.friendIds, query.date);
  }
}
