import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { MessagesQueryDto } from '../dtos/messages-query.dto';
import { SendMessageDto } from '../dtos/send-message.dto';
import { ChatService } from '../services/chat.service';

// CONTROLLER (C): every route needs a login, and always uses req.user.sub (the logged-in user).
@UseGuards(JwtAuthGuard)
@Controller('chat')
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  // The friend list on the left, with last message and unread count.
  @Get('conversations')
  conversations(@Req() req: any) {
    return this.chat.conversations(req.user.sub);
  }

  // The number on the menu badge.
  @Get('unread')
  async unread(@Req() req: any) {
    return { unread: await this.chat.unread(req.user.sub) };
  }

  // Messages with one friend (newest 50; add ?before=MESSAGE_ID for older ones).
  @Get('with/:friendId')
  thread(@Req() req: any, @Param('friendId', ParseUUIDPipe) friendId: string, @Query() query: MessagesQueryDto) {
    return this.chat.thread(req.user.sub, friendId, query.before);
  }

  @Post('with/:friendId')
  send(@Req() req: any, @Param('friendId', ParseUUIDPipe) friendId: string, @Body() dto: SendMessageDto) {
    return this.chat.send(req.user.sub, friendId, dto.body);
  }

  // "I have read everything from this friend."
  @Post('with/:friendId/read')
  @HttpCode(200)
  read(@Req() req: any, @Param('friendId', ParseUUIDPipe) friendId: string) {
    return this.chat.markRead(req.user.sub, friendId);
  }

  // Unsend one of my own messages.
  @Delete('messages/:id')
  remove(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.chat.remove(req.user.sub, id);
  }
}
