import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, Transporter } from 'nodemailer';

export interface MailMessage {
  to: string;
  subject: string;
  html: string;
}

const BREVO_ENDPOINT = 'https://api.brevo.com/v3/smtp/email';

/** แยก "ชื่อ <email>" เป็น { name, email } ตามรูปแบบ sender ของ Brevo */
function parseAddress(value: string): { name?: string; email: string } {
  const m = /^\s*(.*?)\s*<\s*([^>]+)\s*>\s*$/.exec(value);
  if (!m) return { email: value.trim() };
  const name = m[1].replace(/^"|"$/g, '').trim();
  return name ? { name, email: m[2] } : { email: m[2] };
}

/**
 * ส่งอีเมล — ใช้ Brevo Transactional API ถ้าตั้ง BREVO_API_KEY,
 * ไม่งั้นใช้ SMTP (SMTP_HOST); ถ้าไม่ได้ตั้งทั้งคู่จะข้ามการส่ง (คืน 'SKIPPED')
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly brevoApiKey: string | undefined;
  private readonly transporter: Transporter | null;
  private readonly from: string;

  constructor(config: ConfigService) {
    this.from = config.get<string>('mail.from')!;
    this.brevoApiKey = config.get<string>('mail.brevoApiKey');
    const host = config.get<string>('mail.host');
    this.transporter =
      !this.brevoApiKey && host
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
    if (this.brevoApiKey) {
      this.logger.log('Email notifications are sent via Brevo');
    } else if (!this.transporter) {
      this.logger.warn(
        'Neither BREVO_API_KEY nor SMTP_HOST is set; email notifications are disabled',
      );
    }
  }

  get enabled(): boolean {
    return !!this.brevoApiKey || this.transporter !== null;
  }

  async send(message: MailMessage): Promise<'SENT' | 'SKIPPED'> {
    if (this.brevoApiKey) {
      await this.sendViaBrevo(this.brevoApiKey, message);
      return 'SENT';
    }
    if (!this.transporter) return 'SKIPPED';
    await this.transporter.sendMail({ from: this.from, ...message });
    return 'SENT';
  }

  private async sendViaBrevo(apiKey: string, message: MailMessage) {
    const res = await fetch(BREVO_ENDPOINT, {
      method: 'POST',
      headers: {
        'api-key': apiKey,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        sender: parseAddress(this.from),
        to: [parseAddress(message.to)],
        subject: message.subject,
        htmlContent: message.html,
      }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`Brevo send failed (${res.status}): ${detail}`);
    }
  }
}
