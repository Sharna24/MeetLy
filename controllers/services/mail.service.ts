import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

// "Meetly <meetly@gmail.com>"  ->  { name: "Meetly", email: "meetly@gmail.com" }
export function parseFrom(from: string): { name?: string; email: string } {
  const m = from.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  if (m) return { name: m[1].trim() || undefined, email: m[2].trim() };
  return { email: from.trim() };
}

// Sends emails. Two ways, the first one that is set up is used:
//  1. BREVO_API_KEY (+ MAIL_FROM): sends over the web (HTTPS). Works everywhere, also on Render's free plan.
//  2. SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS (+ MAIL_FROM): normal email server.
// While developing (neither is set), the code is printed in the backend window instead, so you can test.
@Injectable()
export class MailService {
  private readonly log = new Logger(MailService.name);

  constructor(private readonly config: ConfigService) {}

  async sendAdminCode(to: string, otp: string, minutes: number): Promise<void> {
    const subject = 'Your Meetly admin sign-in code';
    const text = `Your Meetly admin code is ${otp}.\n\nIt works for ${minutes} minutes. If you did not ask for it, ignore this email and tell the other admins.`;

    const apiKey = this.config.get<string>('BREVO_API_KEY')?.trim();
    if (apiKey) return this.sendWithBrevoApi(apiKey, to, subject, text);

    const host = this.config.get<string>('SMTP_HOST');
    if (host) return this.sendWithSmtp(host, to, subject, text);

    if (process.env.NODE_ENV === 'production') {
      throw new ServiceUnavailableException('Email is not set up on the server yet');
    }
    this.log.warn(`[DEV] Admin code for ${to}: ${otp} (no BREVO_API_KEY or SMTP_HOST set, so no email was sent)`);
  }

  private async sendWithBrevoApi(apiKey: string, to: string, subject: string, text: string): Promise<void> {
    const from = this.config.get<string>('MAIL_FROM')?.trim();
    if (!from) {
      this.log.error('MAIL_FROM is missing: set it to your verified Brevo sender, for example Meetly <you@gmail.com>');
      throw new ServiceUnavailableException('Email is not set up on the server yet');
    }
    try {
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': apiKey, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ sender: parseFrom(from), to: [{ email: to }], subject, textContent: text }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) {
        const detail = (await res.text().catch(() => '')).slice(0, 300);
        this.log.error(`Brevo refused the admin code email (HTTP ${res.status}): ${detail}`);
        throw new ServiceUnavailableException('Could not send the email. Try again in a minute.');
      }
    } catch (e) {
      if (e instanceof ServiceUnavailableException) throw e;
      this.log.error(`Could not reach Brevo: ${(e as Error).message}`);
      throw new ServiceUnavailableException('Could not send the email. Try again in a minute.');
    }
  }

  private async sendWithSmtp(host: string, to: string, subject: string, text: string): Promise<void> {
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
      await transport.sendMail({ from: this.config.get<string>('MAIL_FROM') ?? user, to, subject, text });
    } catch (e) {
      this.log.error(`Could not send the admin code email: ${(e as Error).message}`);
      throw new ServiceUnavailableException('Could not send the email. Try again in a minute.');
    }
  }
}
