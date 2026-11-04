/**
 * ค่าคงที่สำหรับ audit log (ตาราง audit_logs) — ใช้ร่วมกันทั้งระบบ
 */

/** ประเภทการกระทำ (audit_logs.action_type) */
export const AUDIT_ACTION_TYPE = {
  /** สร้างข้อมูลใหม่ */
  CREATE: 'CREATE',
  LOGIN: 'LOGIN',
  LOGOUT: 'LOGOUT',
  /** แก้ไขข้อมูล */
  UPDATE: 'UPDATE',
  /** ลบข้อมูล (รวม soft delete) */
  DELETE: 'DELETE',
  /** กู้คืนข้อมูล */
  RESTORE: 'RESTORE',
  /** เข้าดู/ดึงข้อมูล (ใช้เมื่อจำเป็นต้อง audit การอ่าน) */
  READ: 'READ',
  /** ส่งออกข้อมูล/ไฟล์ */
  EXPORT: 'EXPORT',
} as const;
export type AuditActionType =
  (typeof AUDIT_ACTION_TYPE)[keyof typeof AUDIT_ACTION_TYPE];

/** ประเภทผู้กระทำ (audit_logs.actor_type) */
export const AUDIT_ACTOR_TYPE = {
  /** ผู้ใช้ในระบบ */
  USER: 'USER',
  /** ระบบทำเอง (cron/job/automation) */
  SYSTEM: 'SYSTEM',
} as const;
export type AuditActorType =
  (typeof AUDIT_ACTOR_TYPE)[keyof typeof AUDIT_ACTOR_TYPE];

/** ช่องทางที่เกิดการกระทำ (audit_logs.source_type) */
export const AUDIT_SOURCE_TYPE = {
  /** ผ่านหน้าเว็บ */
  WEB: 'WEB',
  /** เรียกผ่าน API โดยตรง */
  API: 'API',
  /** ระบบภายใน */
  SYSTEM: 'SYSTEM',
} as const;
export type AuditSourceType =
  (typeof AUDIT_SOURCE_TYPE)[keyof typeof AUDIT_SOURCE_TYPE];

/**
 * ผลลัพธ์ของเหตุการณ์ (audit_logs.result)
 *
 * - SUCCESS  ทำสำเร็จ
 * - WARNING  ถูกปฏิเสธจากฝั่งผู้ใช้ เช่น ข้อมูลไม่ถูกต้อง ซ้ำ ไม่พบ ไม่มีสิทธิ์ (HTTP 4xx)
 * - FAILED   ระบบผิดพลาด (HTTP 5xx / error ที่ไม่คาดคิด)
 */
export const AUDIT_RESULT = {
  SUCCESS: 'SUCCESS',
  WARNING: 'WARNING',
  FAILED: 'FAILED',
} as const;
export type AuditResult = (typeof AUDIT_RESULT)[keyof typeof AUDIT_RESULT];
