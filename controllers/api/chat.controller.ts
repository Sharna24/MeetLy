import {
  Body, Controller, Delete, Get, Header, HttpCode, Param, ParseUUIDPipe, Post, Query, Req, StreamableFile, UploadedFile,
  UseGuards, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { JwtAuthGuard } from '../../backend/src/common/guards/jwt-auth.guard';
import { MAX_IMAGE_MB } from '../../backend/src/config/posts.config';
import { MessagesQueryDto } from '../../models/dtos/messages-query.dto';
import { SendMessageDto } from '../../models/dtos/send-message.dto';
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

  // Text, a picture, or both (multipart/form-data: "body" as text, the picture in the file field "image").
  // Plain JSON with just a body still works. The picture is cleaned by ImageService before it is saved.
  @Post('with/:friendId')
  @UseInterceptors(FileInterceptor('image', { limits: { fileSize: MAX_IMAGE_MB * 1024 * 1024, files: 1 } }))
  send(
    @Req() req: any,
    @Param('friendId', ParseUUIDPipe) friendId: string,
    @Body() dto: SendMessageDto,
    @UploadedFile() image?: { buffer: Buffer },
  ) {
    return this.chat.send(req.user.sub, friendId, dto.body, image?.buffer);
  }

  // "I have read everything from this friend."
  @Post('with/:friendId/read')
  @HttpCode(200)
  read(@Req() req: any, @Param('friendId', ParseUUIDPipe) friendId: string) {
    return this.chat.markRead(req.user.sub, friendId);
  }

  // The picture of a message, for <img>/blob loading with the login cookie. Only the two people in the chat get it.
  @Get('messages/:id/image')
  @Header('Cache-Control', 'private, no-cache') // re-checked every time, so an ex-friend loses access at once
  @Header('X-Content-Type-Options', 'nosniff')
  async image(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return new StreamableFile(await this.chat.image(req.user.sub, id), { type: 'image/jpeg' });
  }

  // Unsend one of my own messages.
  @Delete('messages/:id')
  remove(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.chat.remove(req.user.sub, id);
  }
}
