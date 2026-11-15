/**
 * ค่าคงที่ของระบบสิทธิ์ (menu + action) ที่ใช้ร่วมกันทั้งระบบ
 */

/**
 * action ของเมนู (menu_actions.action_code)
 *
 * เพิ่ม action ใหม่ได้โดย: เพิ่มแถวใน menu_actions (prisma/sql/permission-management.sql)
 * + เพิ่ม code ที่นี่ แล้วใช้กับ @RequireMenuPermission() — กติกาการครอบคลุมอยู่ที่ actionsGranting()
 * ทุกเมนูเลือกได้ทุก action
 */
export const MENU_ACTION = {
  /** เข้าหน้า/ดูข้อมูล — มี action ใดในเมนูนั้นก็ถือว่าดูได้ */
  VIEW: 'VIEW',
  /** เพิ่มข้อมูล (รวมนำเข้าไฟล์) */
  CREATE: 'CREATE',
  /**
   * แก้ไขข้อมูลของทุกคนที่เห็น (รวมเปลี่ยนสถานะ เก็บถาวร เผยแพร่ ประกาศผล)
   * ไม่มี EDIT แต่มี CREATE = แก้ได้เฉพาะของที่ตัวเองสร้าง (ดู owner ใน @RequireMenuPermission)
   */
  EDIT: 'EDIT',
  /** ลบข้อมูล */
  DELETE: 'DELETE',
  /** จัดการทั้งหมด — ครอบคลุมทุก action */
  MANAGE: 'MANAGE',
} as const;
export type MenuAction = (typeof MENU_ACTION)[keyof typeof MENU_ACTION];

/**
 * path ของเมนู (menus.path) ที่ฝั่ง server ใช้ตรวจสิทธิ์ — ต้องตรงกับ route ฝั่ง client
 */
export const MENU_PATH = {
  ACADEMIC_TERM: '/academic-data/academic-period',
  COURSE: '/academic-data/courses',
  DASHBOARD: '/dashboard',
  EVALUATION_ASSIGNMENT: '/evaluation/assignment',
  EVALUATION_HISTORY: '/evaluation/history',
  FORMS: '/form-management/forms',
  FORM_TEMPLATES: '/form-management/templates',
  FORM_RUBRIC: '/form-management/rubric',
  GROUP_PERMISSION: '/permission-management/group-permission',
  USER: '/permission-management/user',
  GROUP: '/academic-data/groups',
  MY_EVALUATIONS: '/evaluation/my-evaluations',
  MY_SCORES: '/score/my-scores',
  ORGANIZATION: '/academic-data/organization',
  SCORE_EXPORT: '/score/export',
  STUDENT: '/academic-data/students',
  VIEW_SCORES: '/score/view-scores',
} as const;

/** เมนูที่แก้แบบฟอร์มได้ — มี MANAGE เมนูใดเมนูหนึ่งก็แก้แบบฟอร์มได้ */
export const FORM_MENU_PATHS = [
  MENU_PATH.FORMS,
  MENU_PATH.FORM_TEMPLATES,
  MENU_PATH.FORM_RUBRIC,
] as const;

/** เมนูที่ต้องอ่านข้อมูลกลุ่มสิทธิ์ (หน้าผู้ใช้งานเลือกกลุ่มให้ผู้ใช้) */
export const PERMISSION_MENU_PATHS = [
  MENU_PATH.GROUP_PERMISSION,
  MENU_PATH.USER,
] as const;

/**
 * action ที่ให้สิทธิ์ตาม action ที่ต้องการ
 *  - VIEW: null = มี action ใดก็ได้ในเมนูนั้น
 *  - อื่นๆ: ตัวมันเอง หรือ MANAGE
 */
export function actionsGranting(required: string): string[] | null {
  const code = required.toUpperCase();
  if (code === MENU_ACTION.VIEW) return null;
  return code === MENU_ACTION.MANAGE ? [code] : [code, MENU_ACTION.MANAGE];
}
