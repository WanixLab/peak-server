import { Global, Module } from '@nestjs/common';
import { MailService } from './mail.service';
import { MailTemplateRenderer } from './mail-template.renderer';
import { NotificationController } from './notification.controller';
import { NotificationService } from './notification.service';

/** แจ้งเตือนในระบบ + อีเมล (SMTP) — global ให้ module อื่นเรียก NotificationService ได้เลย */
@Global()
@Module({
  controllers: [NotificationController],
  providers: [NotificationService, MailService, MailTemplateRenderer],
  exports: [NotificationService],
})
export class NotificationModule {}
