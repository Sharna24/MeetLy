import {
  Body, Controller, Get, HttpCode, Post, Req, Res, UnauthorizedException, UseGuards,
} from '@nestjs/common';
import { IsNotEmpty, IsString } from 'class-validator';
import { Response } from 'express';
import { JwtAuthGuard } from '../../backend/src/common/guards/jwt-auth.guard';
import { AuthService } from '../services/auth.service';
import { UsersService } from '../services/users.service';
import { AdminOtpService } from '../services/admin-otp.service';
import { ADMIN_SESSION, adminOtpRequired } from '../../backend/src/config/admin-otp.config';
import { VerifyAdminOtpDto } from '../../models/dtos/admin-otp.dto';

class GoogleLoginDto {
  @IsString()
  @IsNotEmpty()
  credential: string; // the ID token Google gives the browser
}

const COOKIE_NAME = 'token';
const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000;
const ADMIN_SESSION_MS = 8 * 60 * 60 * 1000; // the same as ADMIN_SESSION (8h)

// CONTROLLER (C): receives requests, calls the service, sends the response.
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly users: UsersService,
    private readonly otp: AdminOtpService,
  ) {}

  @Post('google')
  @HttpCode(200)
  async google(@Body() body: GoogleLoginDto, @Res({ passthrough: true }) res: Response) {
    const { user: found, token } = await this.auth.loginWithGoogle(body.credential);
    // An admin still has to enter the emailed code before the admin panel opens.
    const user = Object.assign(found, { adminVerified: found.role === 'admin' && !adminOtpRequired() });
    res.cookie(COOKIE_NAME, token, {
      httpOnly: true, // JavaScript in the browser cannot read it
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: SEVEN_DAYS,
    });
    return user;
  }

  // Admin step 2: an email with a 6-digit code goes to the admin's own address.
  @UseGuards(JwtAuthGuard)
  @Post('admin/request-otp')
  @HttpCode(200)
  requestAdminOtp(@Req() req: any) {
    return this.otp.request(req.user.sub);
  }

  // Admin step 3: the right code opens an 8-hour admin session.
  @UseGuards(JwtAuthGuard)
  @Post('admin/verify-otp')
  @HttpCode(200)
  async verifyAdminOtp(@Req() req: any, @Body() body: VerifyAdminOtpDto, @Res({ passthrough: true }) res: Response) {
    const token = await this.otp.verify(req.user.sub, body.otp, body.code);
    res.cookie(COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: ADMIN_SESSION_MS,
    });
    const user = await this.users.findById(req.user.sub);
    return user && Object.assign(user, { adminVerified: true });
  }

  @Post('logout')
  @HttpCode(200)
  logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie(COOKIE_NAME);
    return { ok: true };
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  async me(@Req() req: any) {
    const found = await this.users.findById(req.user.sub);
    const user = found && Object.assign(found, { adminVerified: found.role === 'admin' && req.user.adm === true });
    if (!user) throw new UnauthorizedException('User no longer exists');
    return user;
  }
}
