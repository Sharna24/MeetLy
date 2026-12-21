import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { DataSource } from 'typeorm';
import { User } from '../../../../models/entities/user.entity';
import { adminOtpRequired } from '../../config/admin-otp.config';

// Runs before a protected route: reads the login cookie, checks it is valid,
// and reloads the user so blocks and role changes take effect immediately.
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService, private readonly dataSource: DataSource) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest();
    const token = req.cookies?.token;
    if (!token) throw new UnauthorizedException('Not logged in');
    let payload: { sub: string; role?: string; adm?: boolean };
    try {
      payload = await this.jwt.verifyAsync(token);
    } catch {
      throw new UnauthorizedException('Login expired');
    }

    const user = await this.dataSource
      .getRepository(User)
      .findOne({ where: { id: payload.sub }, select: ['id', 'role', 'status', 'suspendedUntil'] });
    if (!user) throw new UnauthorizedException('User no longer exists');
    if (user.status === 'blocked') {
      // A timed suspension ends automatically when its end time passes.
      if (user.suspendedUntil && new Date(user.suspendedUntil).getTime() <= Date.now()) {
        await this.dataSource.getRepository(User).update(user.id, { status: 'active', suspendedUntil: null });
      } else {
        throw new ForbiddenException('Your account has been blocked');
      }
    }

    // adm = a verified admin (signed in with the emailed code). Only the tests switch the code off.
    req.user = { sub: user.id, role: user.role, adm: user.role === 'admin' && (payload.adm === true || !adminOtpRequired()) };
    return true;
  }
}
