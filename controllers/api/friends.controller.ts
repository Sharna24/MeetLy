import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../backend/src/common/guards/jwt-auth.guard';
import { SearchUsersDto } from '../../models/dtos/search-users.dto';
import { SendRequestDto } from '../../models/dtos/send-request.dto';
import { FriendsService } from '../services/friends.service';

// CONTROLLER (C): every route needs a login, and always uses req.user.sub (the logged-in user).
@UseGuards(JwtAuthGuard)
@Controller('friends')
export class FriendsController {
  constructor(private readonly friends: FriendsService) {}

  @Get()
  overview(@Req() req: any) {
    return this.friends.overview(req.user.sub);
  }

  @Get('search')
  search(@Req() req: any, @Query() query: SearchUsersDto) {
    return this.friends.search(req.user.sub, query.q);
  }

  @Post('requests')
  send(@Req() req: any, @Body() dto: SendRequestDto) {
    return this.friends.sendRequest(req.user.sub, dto.userId);
  }

  @Post('requests/:id/accept')
  @HttpCode(200)
  accept(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.friends.accept(req.user.sub, id);
  }

  @Delete('requests/:id')
  decline(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.friends.removeRequest(req.user.sub, id);
  }

  @Delete(':id')
  unfriend(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.friends.unfriend(req.user.sub, id);
  }
}