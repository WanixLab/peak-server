import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { nowLocal } from '../../common/time.util';
import { PrismaService } from '../../database/prisma.service';
import { MailService } from './mail.service';
import { MailTemplateRenderer, TemplateData } from './mail-template.renderer';
import { NOTIFICATION_CATALOG, NotificationType } from './notification.catalog';

export interface NotifyInput {
  userIds: string[];
  type: NotificationType;
  /** ตัวแปรของ template — name ของผู้รับใส่ให้อัตโนมัติ */
  data: TemplateData;
  /** path ฝั่ง client เช่น /evaluation/my-evaluations */
  link?: string;
  /** กันส่งซ้ำต่อผู้รับ (unique user_id + dedupe_key) */
  dedupeKey?: string;
}

/** ข้อมูลตัวอย่างสำหรับอีเมลทดสอบ — ครอบคลุมตัวแปรของทุก template */
const TEST_MAIL_SAMPLE = {
  name: 'ผู้ทดสอบ ระบบ',
  title: 'ตัวอย่างงานประเมิน',
  course: '88812159 ตัวอย่างรายวิชา',
  startAt: '1 ม.ค. 2569 09:00',
  dueAt: '15 ม.ค. 2569 23:59',
  pendingCount: 3,
  targetName: 'ทีมตัวอย่าง',
  requester: 'นิสิต ตัวอย่าง',
  reason: 'ตัวอย่างเหตุผลที่ยื่นคำร้อง',
  statusLabel: 'อนุมัติ',
  response: 'ตัวอย่างความเห็นของผู้พิจารณา',
  expiresIn: '30 นาที',
};

/**
 * แจ้งเตือนในระบบ + อีเมล
 * - บันทึก notifications ทันที (อยู่ใน request)
 * - ส่งอีเมลเบื้องหลัง ไม่ทำให้ request ช้า/ล้มเหลว ผลการส่งเก็บใน email_status
 */
@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);
  private readonly appUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly renderer: MailTemplateRenderer,
    config: ConfigService,
  ) {
    this.appUrl = config.get<string>('notification.appUrl')!;
  }

  /** คืนจำนวนผู้รับที่ถูกสร้างการแจ้งเตือนจริง (ไม่นับที่ซ้ำ dedupe) */
  async notify(input: NotifyInput): Promise<number> {
    const ids = [...new Set(input.userIds)];
    if (ids.length === 0) return 0;
    const users = await this.prisma.user.findMany({
      where: { id: { in: ids }, is_active: true },
      select: { id: true, name: true, email: true },
    });
    const entry = NOTIFICATION_CATALOG[input.type];
    const url = input.link ? `${this.appUrl}${input.link}` : this.appUrl;
    let created = 0;
    for (const user of users) {
      const data = {
        ...input.data,
        name: user.name,
        link: url,
        appUrl: this.appUrl,
      };
      const title = entry.title(data);
      let id: string;
      try {
        const row = await this.prisma.notifications.create({
          data: {
            user_id: user.id,
            type: input.type,
            title,
            message: entry.message(data),
            link: input.link ?? null,
            dedupe_key: input.dedupeKey ?? null,
            email_status:
              this.mail.enabled && user.email ? 'PENDING' : 'SKIPPED',
            created_at: nowLocal(),
          },
          select: { id: true },
        });
        id = row.id;
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        ) {
          continue; // ส่งไปแล้ว (dedupe)
        }
        throw error;
      }
      created++;
      if (this.mail.enabled && user.email) {
        void this.deliver(id, user.email, title, entry.template, data);
      }
    }
    return created;
  }

  /**
   * ส่งอีเมลตรงโดยไม่บันทึกในกล่องแจ้งเตือน (เช่น ลืมรหัสผ่าน)
   * link = path ฝั่ง client — คืน false ถ้าไม่ได้ตั้ง SMTP
   */
  async sendDirectMail(input: {
    to: string;
    subject?: string;
    template: string;
    data: TemplateData;
    link: string;
  }): Promise<boolean> {
    if (!this.mail.enabled) return false;
    const { subject, html } = this.renderer.render(
      input.template,
      {
        ...input.data,
        link: `${this.appUrl}${input.link}`,
        appUrl: this.appUrl,
      },
      input.subject ?? '',
    );
    await this.mail.send({ to: input.to, subject, html });
    return true;
  }

  /** รายชื่อ template อีเมลทั้งหมด (สำหรับ API ส่งทดสอบ) */
  get mailTemplates(): string[] {
    return this.renderer.templateNames;
  }

  /**
   * ส่งอีเมลทดสอบด้วยข้อมูลตัวอย่าง — template ว่าง = ส่งทุกแบบ
   * คืนผลแยกรายฉบับ (ส่งได้/ผิดพลาด) ไม่ throw
   */
  async sendTestMail(to: string, template?: string) {
    const names = template ? [template] : this.renderer.templateNames;
    const results: {
      template: string;
      subject: string;
      status: string;
      error?: string;
    }[] = [];
    for (const name of names) {
      try {
        const rendered = this.renderer.render(name, {
          ...TEST_MAIL_SAMPLE,
          link: this.appUrl,
          appUrl: this.appUrl,
        });
        const status = await this.mail.send({ to, ...rendered });
        results.push({ template: name, subject: rendered.subject, status });
      } catch (error) {
        results.push({
          template: name,
          subject: '',
          status: 'FAILED',
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    return results;
  }

  private async deliver(
    id: string,
    to: string,
    subject: string,
    template: string,
    data: TemplateData,
  ) {
    try {
      const rendered = this.renderer.render(template, data, subject);
      const status = await this.mail.send({ to, ...rendered });
      await this.prisma.notifications.update({
        where: { id },
        data: { email_status: status, email_sent_at: nowLocal() },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Email to notification ${id} failed: ${message}`);
      await this.prisma.notifications
        .update({
          where: { id },
          data: { email_status: 'FAILED', email_error: message.slice(0, 1000) },
        })
        .catch(() => undefined);
    }
  }

  // ==========================================================================
  // หาผู้รับ
  // ==========================================================================

  /** ผู้ใช้ของผู้ถูกประเมิน — นักศึกษา หรือสมาชิกกลุ่มในรายวิชาของงาน */
  async userIdsOfTargets(targetIds: string[]): Promise<string[]> {
    if (targetIds.length === 0) return [];
    const targets = await this.prisma.assignment_targets.findMany({
      where: { id: { in: targetIds } },
      select: {
        students: { select: { user_id: true } },
        user_id: true,
        group_id: true,
        assignments: { select: { course_id: true } },
      },
    });
    const ids = targets.flatMap((t) =>
      t.students ? [t.students.user_id] : t.user_id ? [t.user_id] : [],
    );
    const groups = targets.filter((t) => t.group_id);
    if (groups.length) {
      const members = await this.prisma.group_members.findMany({
        where: {
          is_active: true,
          OR: groups.map((t) => ({
            group_id: t.group_id!,
            course_id: t.assignments.course_id,
          })),
        },
        select: { user_id: true },
      });
      ids.push(...members.map((m) => m.user_id));
    }
    return [...new Set(ids)];
  }

  /** ผู้สร้างงานประเมิน (created_by เก็บเป็น username) */
  async userIdsOfUsernames(usernames: (string | null | undefined)[]) {
    const names = [...new Set(usernames.filter((n): n is string => !!n))];
    if (names.length === 0) return [];
    const users = await this.prisma.user.findMany({
      where: { username: { in: names }, is_active: true },
      select: { id: true },
    });
    return users.map((u) => u.id);
  }
}
