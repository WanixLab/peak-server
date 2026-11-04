import { SetMetadata } from '@nestjs/common';
import type { AuditEventDef } from '../../../../constants';

export const AUDIT_METADATA = 'peak:audit';

export interface AuditOptions {
  /**
   * - full   (default) interceptor บันทึกทั้งสำเร็จและไม่สำเร็จ
   * - errors service บันทึกตอนสำเร็จเองแล้ว (มี field changes) →
   *          interceptor บันทึกเฉพาะตอนถูกปฏิเสธ/ผิดพลาดที่ service ยังไม่ได้บันทึก
   */
  mode?: 'full' | 'errors';
  /** ชื่อ route param ที่เป็น id ของ entity (default 'id') */
  entityParam?: string;
}

export interface AuditMetadata extends AuditOptions {
  event: AuditEventDef;
}

/**
 * ผูก audit event กับ endpoint — AuditInterceptor บันทึกให้อัตโนมัติ
 * ครอบตั้งแต่ ValidationPipe จนจบ handler จึงเก็บได้ทั้ง สำเร็จ / เตือน / ล้มเหลว
 *
 * @example
 * @Post('forms')
 * @Audit(AUDIT_EVENT.FORM_CREATED)
 * create(...) {}
 */
export const Audit = (event: AuditEventDef, options: AuditOptions = {}) =>
  SetMetadata(AUDIT_METADATA, { event, ...options } satisfies AuditMetadata);
