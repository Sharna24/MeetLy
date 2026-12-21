import { Controller, Get, Patch, Param, Body, Req, UseGuards, ParseUUIDPipe } from '@nestjs/common';
import { JwtAuthGuard } from '../../backend/src/common/guards/jwt-auth.guard';
import { AdminGuard } from '../../backend/src/common/guards/admin.guard';
import { AdminService } from '../services/admin.service';
import { AdminUpdateProfileDto } from '../../models/dtos/admin-update-profile.dto';
import { WarnUserDto } from '../../models/dtos/warn-user.dto';
import { BlockUserDto } from '../../models/dtos/block-user.dto';
import { AssignBadgeDto } from '../../models/dtos/assign-badge.dto';
import { ResolveReportDto } from '../../models/dtos/resolve-report.dto';
import type { AuthRequest } from '../../backend/src/common/auth-request';

@Controller('admin')
@UseGuards(JwtAuthGuard, AdminGuard)
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('dashboard')
  getDashboard() {
    return this.adminService.getDashboardData();
  }

  @Get('users/:id/details')
  getUserDetails(@Param('id', ParseUUIDPipe) id: string) {
    return this.adminService.getUserDetails(id);
  }

  @Get('profile')
  getProfile(@Req() req: AuthRequest) {
    return this.adminService.getProfile(req.user.sub);
  }

  @Patch('profile')
  updateProfile(@Req() req: AuthRequest, @Body() dto: AdminUpdateProfileDto) {
    return this.adminService.updateProfile(req.user.sub, dto);
  }

  @Patch('users/:id/verify')
  verifyFaculty(@Param('id') id: string) {
    return this.adminService.verifyFaculty(id);
  }

  @Patch('users/:id/warn')
  warnUser(@Req() req: AuthRequest, @Param('id') id: string, @Body() dto: WarnUserDto) {
    return this.adminService.warnUser(id, dto.message, dto.category, req.user.sub);
  }

  @Patch('users/:id/block')
  blockUser(@Req() req: AuthRequest, @Param('id') id: string, @Body() dto: BlockUserDto) {
    return this.adminService.blockUser(id, dto?.reason, req.user.sub);
  }

  @Patch('users/:id/unblock')
  unblockUser(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.adminService.unblockUser(id, req.user.sub);
  }

  @Patch('users/:id/badge')
  assignBadgeTitle(@Param('id') id: string, @Body() dto: AssignBadgeDto) {
    return this.adminService.assignBadgeTitle(id, dto.badgeTitle ?? null);
  }

  @Patch('reports/:id')
  resolveReport(@Req() req: AuthRequest, @Param('id') id: string, @Body() dto: ResolveReportDto) {
    return this.adminService.resolveReport(id, dto.status, dto.adminNote, req.user.sub);
  }
}
