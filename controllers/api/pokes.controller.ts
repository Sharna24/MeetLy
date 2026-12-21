import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../backend/src/common/guards/jwt-auth.guard';
import { CounterPokeDto } from '../../models/dtos/counter-poke.dto';
import { CreatePokeDto } from '../../models/dtos/create-poke.dto';
import { FreeWithQueryDto } from '../../models/dtos/free-with-query.dto';
import { PokesService } from '../services/pokes.service';

// CONTROLLER (C): every route needs a login, and always uses req.user.sub (the logged-in user).
@UseGuards(JwtAuthGuard)
@Controller('pokes')
export class PokesController {
  constructor(private readonly pokes: PokesService) {}

  @Get()
  overview(@Req() req: any) {
    return this.pokes.overview(req.user.sub);
  }

  @Get('summary')
  summary(@Req() req: any) {
    return this.pokes.summary(req.user.sub);
  }

  @Get('free-with/:friendId')
  freeWith(@Req() req: any, @Param('friendId', ParseUUIDPipe) friendId: string, @Query() query: FreeWithQueryDto) {
    return this.pokes.sharedFree(req.user.sub, friendId, query.date);
  }

  @Post()
  create(@Req() req: any, @Body() dto: CreatePokeDto) {
    return this.pokes.create(req.user.sub, dto);
  }

  @Post(':id/accept')
  @HttpCode(200)
  accept(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.pokes.accept(req.user.sub, id);
  }

  @Post(':id/reject')
  @HttpCode(200)
  reject(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.pokes.reject(req.user.sub, id);
  }

  @Post(':id/counter')
  @HttpCode(200)
  counter(@Req() req: any, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CounterPokeDto) {
    return this.pokes.counter(req.user.sub, id, dto);
  }

  @Delete(':id')
  cancel(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.pokes.cancel(req.user.sub, id);
  }
}
