import { Controller, Get, Patch, Param, Body, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { AdminGuard } from '../common/guards/admin.guard';
import { AdminService } from '../services/admin.service';

@Controller('admin')
@UseGuards(JwtAuthGuard, AdminGuard)
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('dashboard')
  getDashboard() {
    return this.adminService.getDashboardData();
  }

  @Patch('users/:id/verify')
  verifyFaculty(@Param('id') id: string) {
    return this.adminService.verifyFaculty(id);
  }

  @Patch('users/:id/warn')
  warnUser(
    @Param('id') id: string,
    @Body('message') message: string,
    @Body('category') category?: string,
  ) {
    return this.adminService.warnUser(id, message, category);
  }

  @Patch('users/:id/block')
  blockUser(@Param('id') id: string) {
    return this.adminService.blockUser(id);
  }

  @Patch('users/:id/unblock')
  unblockUser(@Param('id') id: string) {
    return this.adminService.unblockUser(id);
  }

  @Patch('users/:id/badge')
  assignBadgeTitle(
    @Param('id') id: string,
    @Body('badgeTitle') badgeTitle: string | null,
  ) {
    return this.adminService.assignBadgeTitle(id, badgeTitle);
  }

  @Patch('reports/:id')
  resolveReport(
    @Param('id') id: string,
    @Body('status') status: 'dismissed' | 'warned' | 'blocked',
    @Body('adminNote') adminNote?: string,
  ) {
    return this.adminService.resolveReport(id, status, adminNote);
  }
}