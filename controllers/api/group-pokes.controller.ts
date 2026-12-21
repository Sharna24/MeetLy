import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../backend/src/common/guards/jwt-auth.guard';
import { CreateGroupPokeDto } from '../../models/dtos/create-group-poke.dto';
import { ReplyGroupPokeDto } from '../../models/dtos/reply-group-poke.dto';
import { GroupPokesService } from '../services/group-pokes.service';

// CONTROLLER (C) for group pokes (F18). Every route needs a login and always uses req.user.sub.
@UseGuards(JwtAuthGuard)
@Controller('group-pokes')
export class GroupPokesController {
  constructor(private readonly pokes: GroupPokesService) {}

  @Get()
  overview(@Req() req: any) {
    return this.pokes.overview(req.user.sub);
  }

  @Post()
  create(@Req() req: any, @Body() dto: CreateGroupPokeDto) {
    return this.pokes.create(req.user.sub, dto);
  }

  // An invited friend answers: yes, no, or suggest another time.
  @Post(':id/reply')
  @HttpCode(200)
  reply(@Req() req: any, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReplyGroupPokeDto) {
    return this.pokes.reply(req.user.sub, id, dto);
  }

  @Post(':id/confirm')
  @HttpCode(200)
  confirm(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.pokes.confirm(req.user.sub, id);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.pokes.cancel(req.user.sub, id);
  }
}
