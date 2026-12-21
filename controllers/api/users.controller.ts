import { BadRequestException, Body, Controller, Delete, Get, Patch, Query, Req, Res, UnauthorizedException, UseGuards } from '@nestjs/common';
import { Response } from 'express';
import { JwtAuthGuard } from '../../backend/src/common/guards/jwt-auth.guard';
import { UpdatePrivacyDto } from '../../models/dtos/update-privacy.dto';
import { UpdateProfileDto } from '../../models/dtos/update-profile.dto';
import { UpdateRoutineSharingDto } from '../../models/dtos/update-routine-sharing.dto';
import { UsersService } from '../services/users.service';
import { VisibilityService } from '../services/visibility.service';
import type { AuthRequest } from '../../backend/src/common/auth-request';

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService, private readonly visibility: VisibilityService) {}

  // R4 Routine sharing: who may see my routine (all friends, picked friends, nobody) and how much.
  @UseGuards(JwtAuthGuard)
  @Get('me/routine-sharing')
  routineSharing(@Req() req: AuthRequest) {
    return this.visibility.getSettings(req.user.sub);
  }

  @UseGuards(JwtAuthGuard)
  @Patch('me/routine-sharing')
  updateRoutineSharing(@Req() req: AuthRequest, @Body() dto: UpdateRoutineSharingDto) {
    return this.visibility.updateSettings(req.user.sub, dto);
  }

  @UseGuards(JwtAuthGuard)
  @Patch('me')
  async updateMe(@Req() req: any, @Body() dto: UpdateProfileDto) {
    const user = await this.users.updateProfile(req.user.sub, dto);
    if (!user) throw new UnauthorizedException('User no longer exists');
    return user;
  }

  // Privacy & visibility settings (Ghost Mode toggle).
  @UseGuards(JwtAuthGuard)
  @Get('me/privacy')
  async getPrivacy(@Req() req: AuthRequest) {
    const user = await this.users.findById(req.user.sub);
    if (!user) throw new UnauthorizedException('User no longer exists');
    return { ghostMode: user.ghostMode === true };
  }

  @UseGuards(JwtAuthGuard)
  @Patch('me/privacy')
  async updatePrivacy(@Req() req: AuthRequest, @Body() dto: UpdatePrivacyDto) {
    const user = await this.users.updatePrivacy(req.user.sub, dto);
    if (!user) throw new UnauthorizedException('User no longer exists');
    return user;
  }

  @UseGuards(JwtAuthGuard)
  @Delete('me')
  async deleteMe(@Req() req: AuthRequest, @Res({ passthrough: true }) res: Response) {
    const deleted = await this.users.deleteProfile(req.user.sub);
    if (!deleted) throw new UnauthorizedException('User no longer exists');
    res.clearCookie('token');
    return { ok: true };
  }

  @UseGuards(JwtAuthGuard)
  @Get('search')
  search(@Req() req: AuthRequest, @Query('q') q = '') {
    const term = q.trim();
    if (term.length < 2) throw new BadRequestException('Search term is too short');
    return this.users.search(req.user.sub, term);
  }
}
