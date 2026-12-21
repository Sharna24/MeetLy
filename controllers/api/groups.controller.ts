import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../backend/src/common/guards/jwt-auth.guard';
import { AddGroupMembersDto } from '../../models/dtos/add-group-members.dto';
import { CreateGroupDto } from '../../models/dtos/create-group.dto';
import { MessagesQueryDto } from '../../models/dtos/messages-query.dto';
import { SendGroupMessageDto } from '../../models/dtos/send-group-message.dto';
import { UpdateGroupDto } from '../../models/dtos/update-group.dto';
import { GroupsService } from '../services/groups.service';

// CONTROLLER (C) for group chat (F18). Every route needs a login and always uses req.user.sub.
@UseGuards(JwtAuthGuard)
@Controller('groups')
export class GroupsController {
  constructor(private readonly groups: GroupsService) {}

  @Get()
  list(@Req() req: any) {
    return this.groups.list(req.user.sub);
  }

  // The number on the menu badge (declared before ":id" so that "unread" is not taken for an id).
  @Get('unread')
  async unread(@Req() req: any) {
    return { unread: await this.groups.unread(req.user.sub) };
  }

  @Post()
  create(@Req() req: any, @Body() dto: CreateGroupDto) {
    return this.groups.create(req.user.sub, dto.name, dto.memberIds);
  }

  @Get(':id')
  get(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.groups.get(req.user.sub, id);
  }

  @Patch(':id')
  rename(@Req() req: any, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateGroupDto) {
    return this.groups.rename(req.user.sub, id, dto.name);
  }

  @Delete(':id')
  remove(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.groups.remove(req.user.sub, id);
  }

  @Post(':id/members')
  addMembers(@Req() req: any, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AddGroupMembersDto) {
    return this.groups.addMembers(req.user.sub, id, dto.userIds);
  }

  @Delete(':id/members/:userId')
  removeMember(@Req() req: any, @Param('id', ParseUUIDPipe) id: string, @Param('userId', ParseUUIDPipe) userId: string) {
    return this.groups.removeMember(req.user.sub, id, userId);
  }

  @Post(':id/leave')
  @HttpCode(200)
  leave(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.groups.leave(req.user.sub, id);
  }

  @Get(':id/messages')
  thread(@Req() req: any, @Param('id', ParseUUIDPipe) id: string, @Query() query: MessagesQueryDto) {
    return this.groups.thread(req.user.sub, id, query.before);
  }

  @Post(':id/messages')
  send(@Req() req: any, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SendGroupMessageDto) {
    return this.groups.send(req.user.sub, id, dto.body);
  }

  // "I have read everything in this group."
  @Post(':id/read')
  @HttpCode(200)
  read(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.groups.markRead(req.user.sub, id);
  }

  // Unsend one of my own messages.
  @Delete(':id/messages/:messageId')
  removeMessage(@Req() req: any, @Param('id', ParseUUIDPipe) id: string, @Param('messageId', ParseUUIDPipe) messageId: string) {
    return this.groups.removeMessage(req.user.sub, id, messageId);
  }
}
