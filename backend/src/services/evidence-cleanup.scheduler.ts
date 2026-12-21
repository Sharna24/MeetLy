import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { EvidenceCleanupService } from './evidence-cleanup.service';

// Runs once a day. Tests call runCleanup(date) directly instead of waiting for the timer.
@Injectable()
export class EvidenceCleanupScheduler {
  constructor(private readonly cleanup: EvidenceCleanupService) {}

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async handleCron() {
    if (process.env.NODE_ENV === 'test') return;
    await this.runCleanup();
  }

  runCleanup(now = new Date()) {
    return this.cleanup.cleanupExpired(now);
  }
}
