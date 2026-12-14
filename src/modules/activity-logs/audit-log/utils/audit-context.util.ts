import { AsyncLocalStorage } from 'node:async_hooks';

/** request ที่กำลังทำงาน — ให้ AuditLogService เก็บข้อมูลที่ผู้ใช้กรอกได้แม้ทำรายการไม่สำเร็จ */
export const auditRequest = new AsyncLocalStorage<{ body: unknown }>();

/** ดึง id จากผลลัพธ์ (ServiceResponse.data.id หรือ object.id) */
export function entityIdOf(result: unknown): string | undefined {
  if (!result || typeof result !== 'object') return undefined;
  const data = (result as { data?: unknown }).data ?? result;
  if (data && typeof data === 'object' && 'id' in data) {
    const id = data.id;
    if (typeof id === 'string' || typeof id === 'number') return String(id);
  }
  return undefined;
}
