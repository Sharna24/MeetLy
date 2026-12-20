import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { AdminTasksService } from './admin-tasks.service';

// Runs every 10 minutes. The heavy lifting lives in AdminTasksService.runReminderChecks()
// so tests can call it directly with a chosen date.
@Injectable()
export class AdminTasksScheduler {
  constructor(private readonly tasks: AdminTasksService) {}

  @Cron(CronExpression.EVERY_10_MINUTES)
  async handleCron() {
    // During automated tests the timer would only add noise; tests call runChecks() themselves.
    if (process.env.NODE_ENV === 'test') return;
    await this.runChecks();
  }

  runChecks(now = new Date()) {
    return this.tasks.runReminderChecks(now);
  }
}
