import { HttpException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AUDIT_RESULT, AuditResult } from '../../../../constants';

/** error ที่ถูกบันทึก audit ไปแล้ว — กัน interceptor บันทึกซ้ำ */
const AUDITED = Symbol.for('peak.audit.recorded');

/** Prisma error ที่เกิดจากข้อมูลของผู้ใช้ (ซ้ำ / อ้างอิงไม่ได้ / ไม่พบ) */
const USER_PRISMA_CODES = new Set(['P2002', 'P2003', 'P2025']);

/**
 * แยกผลลัพธ์ของ error
 * - HTTP 4xx และ Prisma error ที่เกิดจากข้อมูลผู้ใช้ → WARNING
 * - ที่เหลือ (5xx / ไม่คาดคิด) → FAILED
 */
export function auditResultOf(error: unknown): AuditResult {
  if (error instanceof HttpException) {
    return error.getStatus() < 500 ? AUDIT_RESULT.WARNING : AUDIT_RESULT.FAILED;
  }
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    USER_PRISMA_CODES.has(error.code)
  ) {
    return AUDIT_RESULT.WARNING;
  }
  return AUDIT_RESULT.FAILED;
}

/** ข้อความ error ที่อ่านได้ (รวม message ของ ValidationPipe ที่เป็น array) */
export function auditErrorMessage(error: unknown): string {
  if (error instanceof HttpException) {
    const body = error.getResponse();
    if (typeof body === 'object' && body && 'message' in body) {
      const message = body.message;
      if (Array.isArray(message)) return message.map(String).join(', ');
      if (typeof message === 'string') return message;
    }
    return error.message;
  }
  return error instanceof Error ? error.message : String(error);
}

export function markAudited(error: unknown): void {
  if (error && typeof error === 'object') {
    (error as Record<symbol, boolean>)[AUDITED] = true;
  }
}

export function isAudited(error: unknown): boolean {
  return Boolean(
    error &&
    typeof error === 'object' &&
    (error as Record<symbol, boolean>)[AUDITED],
  );
}
