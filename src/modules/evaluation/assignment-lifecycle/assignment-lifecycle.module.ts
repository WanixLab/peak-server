import { Injectable, Logger, Module } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import {
  AssignmentLifecycleController,
  ScoreAppealController,
} from './assignment-lifecycle.controller';
import { AssignmentLifecycleService } from './assignment-lifecycle.service';

/** เตือนผู้ประเมินที่ใกล้ครบกำหนดแต่ยังไม่ส่ง — ทุก 30 นาที (กันส่งซ้ำด้วย dedupe_key) */
@Injectable()
export class AssignmentReminderScheduler {
  private readonly logger = new Logger(AssignmentReminderScheduler.name);
  private running = false;

  constructor(private readonly lifecycle: AssignmentLifecycleService) {}

  @Cron(CronExpression.EVERY_30_MINUTES)
  async run() {
    if (this.running) return;
    this.running = true;
    try {
      const sent = await this.lifecycle.remindDueSoon();
      if (sent) this.logger.log(`Sent ${sent} due-date reminder(s)`);
    } catch (error) {
      this.logger.error(
        `Due-date reminders failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      this.running = false;
    }
  }
}

@Module({
  controllers: [AssignmentLifecycleController, ScoreAppealController],
  providers: [AssignmentLifecycleService, AssignmentReminderScheduler],
})
export class AssignmentLifecycleModule {}
