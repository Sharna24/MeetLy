import {
  Body, Controller, Delete, Get, Header, HttpCode, Param, ParseUUIDPipe, Post, Query, Req, StreamableFile,
  UploadedFile, UseGuards, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { AuthRequest } from '../../backend/src/common/auth-request';
import { JwtAuthGuard } from '../../backend/src/common/guards/jwt-auth.guard';
import { MAX_IMAGE_MB } from '../../backend/src/config/posts.config';
import { CreateCommentDto } from '../../models/dtos/create-comment.dto';
import { CreatePostDto } from '../../models/dtos/create-post.dto';
import { FeedQueryDto } from '../../models/dtos/feed-query.dto';
import { PostsService } from '../services/posts.service';

// CONTROLLER (C) for posts and instants (R10), likes and comments (R17).
// Every route needs a login, and always uses req.user.sub (the logged-in user).
@UseGuards(JwtAuthGuard)
@Controller('posts')
export class PostsController {
  constructor(private readonly posts: PostsService) {}

  // The friends feed, newest first (?authorId=... for one person's posts).
  @Get()
  feed(@Req() req: AuthRequest, @Query() query: FeedQueryDto) {
    return this.posts.feed(req.user.sub, query.authorId);
  }

  // multipart/form-data: "body" and "kind" as text, and an optional picture in the file field "image".
  // The file is kept in memory, cleaned by ImageService, and only the cleaned copy is saved.
  @Post()
  @UseInterceptors(FileInterceptor('image', { limits: { fileSize: MAX_IMAGE_MB * 1024 * 1024, files: 1 } }))
  create(@Req() req: AuthRequest, @Body() dto: CreatePostDto, @UploadedFile() image?: { buffer: Buffer }) {
    return this.posts.create(req.user.sub, dto, image?.buffer);
  }

  // The picture itself, for <img src>. Only the author and their friends get it.
  @Get(':id/image')
  @Header('Cache-Control', 'private, no-cache') // re-checked every time, so an ex-friend loses access at once
  @Header('X-Content-Type-Options', 'nosniff')
  async image(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) {
    return new StreamableFile(await this.posts.image(req.user.sub, id), { type: 'image/jpeg' });
  }

  @Delete(':id')
  remove(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.posts.remove(req.user.sub, id);
  }

  @Post(':id/like')
  @HttpCode(200)
  like(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.posts.like(req.user.sub, id);
  }

  @Delete(':id/like')
  unlike(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.posts.unlike(req.user.sub, id);
  }

  @Get(':id/comments')
  comments(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.posts.listComments(req.user.sub, id);
  }

  @Post(':id/comments')
  addComment(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateCommentDto) {
    return this.posts.addComment(req.user.sub, id, dto.body);
  }

  @Delete(':id/comments/:commentId')
  removeComment(
    @Req() req: AuthRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
  ) {
    return this.posts.removeComment(req.user.sub, id, commentId);
  }
}
