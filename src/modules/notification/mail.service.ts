import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, Transporter } from 'nodemailer';

export interface MailMessage {
  to: string;
  subject: string;
  html: string;
}

/** ส่งอีเมลผ่าน SMTP — ถ้าไม่ได้ตั้ง SMTP_HOST จะข้ามการส่ง (คืน 'SKIPPED') */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: Transporter | null;
  private readonly from: string;

  constructor(config: ConfigService) {
    const host = config.get<string>('mail.host');
    this.from = config.get<string>('mail.from')!;
    this.transporter = host
      ? createTransport({
          host,
          port: config.get<number>('mail.port'),
          secure: config.get<boolean>('mail.secure'),
          auth: config.get<string>('mail.user')
            ? {
                user: config.get<string>('mail.user'),
                pass: config.get<string>('mail.pass'),
              }
            : undefined,
        })
      : null;
    if (!this.transporter) {
      this.logger.warn(
        'SMTP_HOST is not set; email notifications are disabled',
      );
    }
  }

  get enabled(): boolean {
    return this.transporter !== null;
  }

  async send(message: MailMessage): Promise<'SENT' | 'SKIPPED'> {
    if (!this.transporter) return 'SKIPPED';
    await this.transporter.sendMail({ from: this.from, ...message });
    return 'SENT';
  }
}
