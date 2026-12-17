import { Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { NotificationsService } from '../services/notifications.service';

// CONTROLLER (C): every route needs a login, and always uses req.user.sub (the logged-in user).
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
