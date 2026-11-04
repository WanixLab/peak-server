import type { AuditLogChange } from '../interfaces/record-audit-log.interface';

/** field ที่ห้ามเก็บค่าจริงลง audit */
const SECRET_FIELDS = new Set(['password', 'password_hash', 'token']);

function toAuditValue(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object' || typeof value === 'function') {
    return JSON.stringify(value) ?? null;
  }
  if (typeof value === 'string') return value;
  if (typeof value === 'symbol') return value.toString();
  return (value as number | boolean | bigint).toString();
}

/**
 * สร้างรายการ field ที่เปลี่ยน (ค่าเดิม → ค่าใหม่) จาก record ก่อนแก้ + ข้อมูลที่จะแก้
 *
 * - ข้ามค่า undefined (= ไม่ได้ส่งมาแก้)
 * - ข้าม field ที่ค่าเดิมกับค่าใหม่เท่ากัน
 * - field ลับ (password ฯลฯ) จะไม่เก็บค่าจริง
 *
 * @example
 * const before = await this.prisma.courses.findUnique({ where: { id } });
 * changes: auditChanges(before, dto)
 */
export function auditChanges(
  before: object | null | undefined,
  patch: object,
): AuditLogChange[] {
  const old = (before ?? {}) as Record<string, unknown>;
  const changes: AuditLogChange[] = [];
  for (const [field, next] of Object.entries(patch)) {
    if (next === undefined) continue;
    if (SECRET_FIELDS.has(field)) {
      changes.push({ field, oldValue: '[HIDDEN]', newValue: '[CHANGED]' });
      continue;
    }
    const oldValue = toAuditValue(old[field]);
    const newValue = toAuditValue(next);
    if (before && oldValue === newValue) continue;
    changes.push({ field, oldValue, newValue });
  }
  return changes;
}
