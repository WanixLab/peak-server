/**
 * ค่าคงที่ของระบบสิทธิ์ (menu + action) ที่ใช้ร่วมกันทั้งระบบ
 */

/**
 * action ของเมนู (menu_actions.action_code)
 *
 * ทุกเมนูมีแค่ VIEW กับ MANAGE (แถวอยู่ใน prisma/sql/menu-actions.sql)
 */
export const MENU_ACTION = {
  /** เข้าหน้า/ดูข้อมูล */
  VIEW: 'VIEW',
  /** จัดการทั้งหมด (เพิ่ม แก้ไข ลบ เปลี่ยนสถานะ ฯลฯ) — ครอบคลุม VIEW */
  MANAGE: 'MANAGE',
} as const;
export type MenuAction = (typeof MENU_ACTION)[keyof typeof MENU_ACTION];

/**
 * path ของเมนู (menus.path) ที่ฝั่ง server ใช้ตรวจสิทธิ์ — ต้องตรงกับ route ฝั่ง client
 */
export const MENU_PATH = {
  ACADEMIC_TERM: '/academic-data/academic-period',
  APPLICATION_LOG: '/activity-logs/application-log',
  CONSENT: '/settings/consent',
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
  REQUEST_LOG: '/activity-logs/request-log',
  STUDENT: '/academic-data/students',
  SUPPORT: '/settings/support',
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
