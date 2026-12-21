import { Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { AdminGuard } from '../../backend/src/common/guards/admin.guard';
import { JwtAuthGuard } from '../../backend/src/common/guards/jwt-auth.guard';
import { NotificationsService } from '../services/notifications.service';

// CONTROLLER (C): user-only notifications (reads/writes only the "notifications" table).
@UseGuards(JwtAuthGuard)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(@Req() req: any) {
    return this.notifications.list(req.user.sub);
  }

  // The number on the menu badge.
  @Get('summary')
  async summary(@Req() req: any) {
    return { unread: await this.notifications.unread(req.user.sub) };
  }

  @Post('read-all')
  @HttpCode(200)
  readAll(@Req() req: any) {
    return this.notifications.markAllRead(req.user.sub);
  }

  // Remove every alert I have already read. (This route must stay above ":id".)
  @Delete('read')
  clearRead(@Req() req: any) {
    return this.notifications.clearRead(req.user.sub);
  }

  @Post(':id/read')
  @HttpCode(200)
  read(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.notifications.markRead(req.user.sub, id);
  }

  @Delete(':id')
  remove(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.notifications.remove(req.user.sub, id);
  }
}

// CONTROLLER (C): admin-only notifications (reads/writes only the "admin_notifications" table).
@UseGuards(JwtAuthGuard, AdminGuard)
@Controller('admin/notifications')
export class AdminNotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(@Req() req: any) {
    return this.notifications.listAdmin(req.user.sub);
  }

  @Get('summary')
  async summary(@Req() req: any) {
    return { unread: await this.notifications.unreadAdmin(req.user.sub) };
  }

  @Post('read-all')
  @HttpCode(200)
  readAll(@Req() req: any) {
    return this.notifications.markAllAdminRead(req.user.sub);
  }

  @Delete('read')
  clearRead(@Req() req: any) {
    return this.notifications.clearAdminRead(req.user.sub);
  }

  @Post(':id/read')
  @HttpCode(200)
  read(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.notifications.markAdminRead(req.user.sub, id);
  }

  @Delete(':id')
  remove(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.notifications.removeAdmin(req.user.sub, id);
  }
}
