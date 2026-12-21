import { Body, Controller, Delete, Get, HttpCode, Put, Req, UseGuards } from '@nestjs/common';
import { CAMPUS_BUILDINGS } from '../../backend/src/common/campus-buildings';
import type { AuthRequest } from '../../backend/src/common/auth-request';
import { JwtAuthGuard } from '../../backend/src/common/guards/jwt-auth.guard';
import { CheckInDto } from '../../models/dtos/check-in.dtos';
import { LocationService } from '../services/location.service';

@UseGuards(JwtAuthGuard)
@Controller('location')
export class LocationController {
  constructor(private readonly location: LocationService) {}

  @Get('buildings')
  buildings() { return CAMPUS_BUILDINGS; }

  @Get('me')
  mine(@Req() req: AuthRequest) { return this.location.mine(req.user.sub); }

  @Put('me')
  checkIn(@Req() req: AuthRequest, @Body() dto: CheckInDto) {
    return this.location.checkIn(req.user.sub, dto);
  }

  @Delete('me')
  @HttpCode(204)
  stop(@Req() req: AuthRequest) { return this.location.stop(req.user.sub); }

  @Get('friends')
  friends(@Req() req: AuthRequest) { return this.location.friends(req.user.sub); }
}