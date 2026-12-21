import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

// Sends emails. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and MAIL_FROM in the backend .env.
// While developing (no SMTP_HOST), the code is printed in the backend window instead, so you can test.
@Injectable()
export class MailService {
  private readonly log = new Logger(MailService.name);

  constructor(private readonly config: ConfigService) {}

  async sendAdminCode(to: string, otp: string, minutes: number): Promise<void> {
    const host = this.config.get<string>('SMTP_HOST');
    if (!host) {
      if (process.env.NODE_ENV === 'production') {
        throw new ServiceUnavailableException('Email is not set up on the server yet');
      }
      this.log.warn(`[DEV] Admin code for ${to}: ${otp} (no SMTP_HOST set, so no email was sent)`);
      return;
    }
    const port = Number(this.config.get<string>('SMTP_PORT') ?? 587);
    const user = this.config.get<string>('SMTP_USER');
    const pass = this.config.get<string>('SMTP_PASS');
    const transport = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: user ? { user, pass } : undefined,
    });
    try {
      await transport.sendMail({
        from: this.config.get<string>('MAIL_FROM') ?? user,
        to,
        subject: 'Your Meetly admin sign-in code',
        text: `Your Meetly admin code is ${otp}.\n\nIt works for ${minutes} minutes. If you did not ask for it, ignore this email and tell the other admins.`,
      });
    } catch (e) {
      this.log.error(`Could not send the admin code email: ${(e as Error).message}`);
      throw new ServiceUnavailableException('Could not send the email. Try again in a minute.');
    }
  }
}
