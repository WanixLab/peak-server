import { Prisma } from '@prisma/client';

/**
 * แปลงค่าต่าง ๆ เป็นข้อความสำหรับเก็บลง audit
 *
 * รายการหลายค่า (สมาชิก, คำถาม ฯลฯ) เก็บบรรทัดละ 1 รายการ — เทียบเพิ่ม/ลบรายบรรทัดได้
 */

export type AuditValues = Record<string, string | null>;

const SECRET_FIELD = /password|token|secret|otp/i;
const MAX_INPUT_LENGTH = 2000;

/** field ที่ห้ามเก็บค่าจริง (must_change_password เป็น boolean จึงเก็บได้) */
export const isSecretField = (field: string, value?: unknown): boolean =>
  SECRET_FIELD.test(field) && typeof value !== 'boolean';

/** วันเวลาใน DB เป็นเวลาไทยอยู่แล้ว (ดู time.util) จึงตัดจาก ISO ได้ตรง ๆ */
export const auditDateTime = (value: Date | null | undefined): string | null =>
  value ? value.toISOString().slice(0, 16).replace('T', ' ') : null;

export const auditDate = (value: Date | null | undefined): string | null =>
  value ? value.toISOString().slice(0, 10) : null;

export const auditList = (
  items: (string | null | undefined)[],
): string | null => items.filter(Boolean).join('\n') || null;

export function auditText(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'string') return value;
  if (value instanceof Date) return auditDateTime(value);
  if (value instanceof Prisma.Decimal) return value.toString();
  if (typeof value === 'object') return JSON.stringify(value);
  return (value as number | boolean | bigint).toString();
}

function maskSecrets(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(maskSecrets);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        isSecretField(key, item) ? '[HIDDEN]' : maskSecrets(item),
      ]),
    );
  }
  return value;
}

/** ข้อมูลที่ผู้ใช้กรอกมา (request body) → ค่ารายช่อง โดยตัดช่องลับออก */
export function auditInput(body: unknown, omit: string[] = []): AuditValues {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return {};
  const values: AuditValues = {};
  for (const [field, value] of Object.entries(body)) {
    if (omit.includes(field) || isSecretField(field, value)) continue;
    const text =
      Array.isArray(value) && value.every((item) => typeof item !== 'object')
        ? auditList(value.map((item) => auditText(item)))
        : auditText(maskSecrets(value));
    if (text !== null) values[field] = text.slice(0, MAX_INPUT_LENGTH);
  }
  return values;
}
