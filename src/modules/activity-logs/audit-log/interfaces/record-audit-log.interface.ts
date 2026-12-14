import {
  AuditActionType,
  AuditActorType,
  AuditResult,
  AuditSourceType,
} from '../../../../constants';

/** การเปลี่ยนแปลงระดับ field (เก็บใน audit_log_details) */
export interface AuditLogChange {
  field: string;
  oldValue?: string | null;
  newValue?: string | null;
}

/**
 * ข้อมูลที่ module อื่นส่งมาให้ AuditLogService.record()
 *
 * required: eventCode, eventName, moduleCode, actionType
 * ที่เหลือ optional (มี default ให้)
 */
export interface RecordAuditLogInput {
  /** รหัสเหตุการณ์ เช่น 'USER_UPDATED' */
  eventCode: string;
  /** ชื่อเหตุการณ์อ่านง่าย เช่น 'แก้ไขข้อมูลผู้ใช้' */
  eventName: string;
  /** รหัส module เช่น 'USER' */
  moduleCode: string;
  /** ชื่อ module เช่น 'จัดการผู้ใช้' */
  moduleName?: string;

  /** ประเภทการกระทำ (CREATE/UPDATE/DELETE/...) */
  actionType: AuditActionType;

  /** ชนิดของ entity ที่ถูกกระทำ เช่น 'user' */
  entityType?: string;
  /** id ของ record ที่ถูกกระทำ */
  entityId?: string;

  /** คำอธิบายเพิ่มเติม */
  description?: string;

  /** ผู้กระทำ (ปกติ = user ที่ล็อกอิน) */
  actor?: {
    id?: string;
    name?: string;
    type?: AuditActorType;
  };

  /** ช่องทาง (default WEB) */
  sourceType?: AuditSourceType;

  /** สำเร็จหรือไม่ (default true) — ใช้ result แทนได้ */
  status?: boolean;

  /** ผลลัพธ์ SUCCESS / WARNING / FAILED (ไม่ระบุ = คำนวณจาก status) */
  result?: AuditResult;

  /**
   * รายการ field ที่เปลี่ยน — ใช้เมื่อ entityType ไม่มี loader ใน AuditSnapshotService
   * (ถ้ามี ระบบเทียบก่อน/หลังจากฐานข้อมูลให้เอง)
   */
  changes?: AuditLogChange[];

  /** ข้อมูลเพิ่มจากผลลัพธ์ที่ไม่ได้อยู่ในตัวข้อมูล เช่น จำนวนผู้รับแจ้งเตือน */
  extraChanges?: AuditLogChange[];
}
