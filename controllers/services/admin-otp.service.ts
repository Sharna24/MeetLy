import { ForbiddenException, HttpException, HttpStatus, Injectable, UnauthorizedException, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, createHmac, randomInt, timingSafeEqual } from 'crypto';
import { IsNull, LessThan, MoreThan, Repository } from 'typeorm';
import {
  ADMIN_SESSION, OTP_DIGITS, OTP_MAX_ATTEMPTS, OTP_MAX_REQUESTS, OTP_TTL_MIN, OTP_WINDOW_MIN,
} from '../../backend/src/config/admin-otp.config';
import { AdminOtp } from '../../models/entities/admin-otp.entity';
import { MailService } from './mail.service';
import { UsersService } from './users.service';

const same = (a: string, b: string) => {
  const x = createHash('sha256').update(a).digest();
  const y = createHash('sha256').update(b).digest();
  return timingSafeEqual(x, y);
};

// SERVICE (S): the emailed code that an admin needs before the admin panel opens.
@Injectable()
export class AdminOtpService {
  constructor(
    @InjectRepository(AdminOtp) private readonly codes: Repository<AdminOtp>,
    private readonly users: UsersService,
    private readonly mail: MailService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  private hash(userId: string, otp: string): string {
    const secret = this.config.get<string>('JWT_SECRET') ?? '';
    return createHmac('sha256', secret).update(`${userId}:${otp}`).digest('hex');
  }

  // A shared secret code on top of the emailed one (optional, set ADMIN_ACCESS_CODE in .env).
  private accessCode(): string {
    return (this.config.get<string>('ADMIN_ACCESS_CODE') ?? '').trim();
  }

  private async admin(userId: string) {
    const user = await this.users.findById(userId);
    if (!user || user.role !== 'admin') throw new ForbiddenException('Admin access only');
    return user;
  }

  private mask(email: string): string {
    const [name, domain] = email.split('@');
    return `${name.slice(0, 2)}${'*'.repeat(Math.max(1, name.length - 2))}@${domain}`;
  }

  // Send a new code to the admin's own email.
  async request(userId: string) {
    const user = await this.admin(userId);

    const since = new Date(Date.now() - OTP_WINDOW_MIN * 60_000);
    const recent = await this.codes.count({ where: { userId, createdAt: MoreThan(since) } });
    if (recent >= OTP_MAX_REQUESTS) {
      throw new HttpException('Too many codes asked for. Please wait a few minutes.', HttpStatus.TOO_MANY_REQUESTS);
    }
    await this.codes.delete({ userId, createdAt: LessThan(new Date(Date.now() - 24 * 60 * 60_000)) }); // tidy up

    const otp = String(randomInt(0, 10 ** OTP_DIGITS)).padStart(OTP_DIGITS, '0');
    const row = await this.codes.save(
      this.codes.create({ userId, codeHash: this.hash(userId, otp), expiresAt: new Date(Date.now() + OTP_TTL_MIN * 60_000) }),
    );
    try {
      await this.mail.sendAdminCode(user.email, otp, OTP_TTL_MIN);
    } catch (e) {
      await this.codes.delete(row.id); // a code nobody received should not count
      throw e;
    }
    return { sentTo: this.mask(user.email), expiresInMinutes: OTP_TTL_MIN, codeRequired: this.accessCode() !== '' };
  }

  // Check the code. When it is right, return a session token that carries "adm" (verified admin).
  async verify(userId: string, otp: string, code?: string): Promise<string> {
    const user = await this.admin(userId);

    const row = await this.codes.findOne({ where: { userId, usedAt: IsNull() }, order: { createdAt: 'DESC' } });
    if (!row || row.expiresAt.getTime() < Date.now()) {
      throw new BadRequestException('That code has expired. Ask for a new one.');
    }
    await this.codes.increment({ id: row.id }, 'attempts', 1);
    const fresh = await this.codes.findOneByOrFail({ id: row.id });
    if (fresh.attempts > OTP_MAX_ATTEMPTS) {
      throw new HttpException('Too many wrong tries. Ask for a new code.', HttpStatus.TOO_MANY_REQUESTS);
    }

    const otpOk = same(this.hash(userId, otp), row.codeHash);
    const need = this.accessCode();
    const codeOk = need === '' || same(code ?? '', need);
    if (!otpOk || !codeOk) {
      const left = Math.max(0, OTP_MAX_ATTEMPTS - fresh.attempts);
      throw new UnauthorizedException(`Wrong code. ${left} ${left === 1 ? 'try' : 'tries'} left.`);
    }

    // The code works once only.
    const used = await this.codes.update({ id: row.id, usedAt: IsNull() }, { usedAt: new Date() });
    if (!used.affected) throw new BadRequestException('That code was already used. Ask for a new one.');

    return this.jwt.signAsync({ sub: user.id, role: user.role, adm: true }, { expiresIn: ADMIN_SESSION });
  }
}
