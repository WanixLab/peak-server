import { TemplateData } from './mail-template.renderer';

/**
 * ชนิดการแจ้งเตือนทั้งหมด — ผูกกับไฟล์ templates/<template>.html
 * แก้ข้อความในอีเมลที่ไฟล์ .html ส่วนหัวข้อ/ข้อความแจ้งเตือนในระบบแก้ที่นี่
 */
export const NOTIFICATION_TYPE = {
  ASSIGNMENT_ASSIGNED: 'ASSIGNMENT_ASSIGNED',
  DUE_REMINDER: 'DUE_REMINDER',
  EXTENSION_GRANTED: 'EXTENSION_GRANTED',
  RESUBMIT_ALLOWED: 'RESUBMIT_ALLOWED',
  RESULTS_RELEASED: 'RESULTS_RELEASED',
  APPEAL_SUBMITTED: 'APPEAL_SUBMITTED',
  APPEAL_RESPONDED: 'APPEAL_RESPONDED',
} as const;
export type NotificationType =
  (typeof NOTIFICATION_TYPE)[keyof typeof NOTIFICATION_TYPE];

interface CatalogEntry {
  template: string;
  title: (d: TemplateData) => string;
  message: (d: TemplateData) => string;
}

export const NOTIFICATION_CATALOG: Record<NotificationType, CatalogEntry> = {
  ASSIGNMENT_ASSIGNED: {
    template: 'assignment-assigned',
    title: (d) => `มีงานประเมินใหม่: ${d.title}`,
    message: (d) => `${d.course} ครบกำหนด ${d.dueAt}`,
  },
  DUE_REMINDER: {
    template: 'due-reminder',
    title: (d) => `เตือนส่งการประเมิน: ${d.title}`,
    message: (d) => `ยังเหลือ ${d.pendingCount} รายการ ครบกำหนด ${d.dueAt}`,
  },
  EXTENSION_GRANTED: {
    template: 'extension-granted',
    title: (d) => `ขยายเวลาประเมิน: ${d.title}`,
    message: (d) => `ส่งได้ถึง ${d.dueAt}`,
  },
  RESUBMIT_ALLOWED: {
    template: 'resubmit-allowed',
    title: (d) => `เปิดให้แก้ไขการประเมิน: ${d.title}`,
    message: (d) => `แก้ไขการประเมิน ${d.targetName} ได้อีกครั้ง`,
  },
  RESULTS_RELEASED: {
    template: 'results-released',
    title: (d) => `ประกาศผลคะแนน: ${d.title}`,
    message: (d) => `${d.course}`,
  },
  APPEAL_SUBMITTED: {
    template: 'appeal-submitted',
    title: (d) => `คำร้องขอทบทวนคะแนน: ${d.title}`,
    message: (d) => `${d.requester} ยื่นคำร้องสำหรับ ${d.targetName}`,
  },
  APPEAL_RESPONDED: {
    template: 'appeal-responded',
    title: (d) => `ผลการพิจารณาคำร้อง: ${d.title}`,
    message: (d) => `${d.statusLabel}`,
  },
};

/** วันที่ในอีเมล — ค่าใน DB เป็นเวลาไทยที่เก็บแบบ UTC (ดู time.util) จึงจัดรูปด้วย timeZone UTC */
export function formatThaiDateTime(date: Date | null | undefined): string {
  if (!date) return '-';
  return date.toLocaleString('th-TH', {
    timeZone: 'UTC',
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}
