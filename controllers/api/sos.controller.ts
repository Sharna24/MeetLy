import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Req, UseGuards } from '@nestjs/common';
import type { AuthRequest } from '../../backend/src/common/auth-request';
import { JwtAuthGuard } from '../../backend/src/common/guards/jwt-auth.guard';
import { AddTrustedDto, PhoneDto, SosLocationDto, TriggerSosDto } from '../../models/dtos/sos.dto';
import { SosService } from '../services/sos.service';

@UseGuards(JwtAuthGuard)
@Controller('sos')
export class SosController {
  constructor(private readonly sos: SosService) {}

  // --- trusted friends ---
  @Get('trusted')
  listTrusted(@Req() req: AuthRequest) { return this.sos.listTrusted(req.user.sub); }

  @Post('trusted')
  addTrusted(@Req() req: AuthRequest, @Body() dto: AddTrustedDto) {
    return this.sos.addTrusted(req.user.sub, dto.userId);
  }

  @Delete('trusted/:userId')
  @HttpCode(204)
  removeTrusted(@Req() req: AuthRequest, @Param('userId', ParseUUIDPipe) userId: string) {
    return this.sos.removeTrusted(req.user.sub, userId);
  }

  @Put('phone')
  setPhone(@Req() req: AuthRequest, @Body() dto: PhoneDto) {
    return this.sos.setPhone(req.user.sub, dto.phone);
  }

  // --- my alert ---
  @Post('alerts')
  trigger(@Req() req: AuthRequest, @Body() dto: TriggerSosDto) {
    return this.sos.trigger(req.user.sub, dto);
  }

  @Get('alerts/active')
  mine(@Req() req: AuthRequest) { return this.sos.mine(req.user.sub); }

  @Put('alerts/active/location')
  @HttpCode(204)
  updateLocation(@Req() req: AuthRequest, @Body() dto: SosLocationDto) {
    return this.sos.updateLocation(req.user.sub, dto);
  }

  @Post('alerts/active/safe')
  @HttpCode(204)
  markSafe(@Req() req: AuthRequest) { return this.sos.markSafe(req.user.sub); }

  // --- alerts sent to me ---
  @Get('alerts/incoming')
  incoming(@Req() req: AuthRequest) { return this.sos.incoming(req.user.sub); }

  @Post('alerts/:id/respond')
  @HttpCode(200)
  respond(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.sos.respond(req.user.sub, id);
  }
}