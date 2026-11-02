/**
 * ค่าคงที่ของระบบสิทธิ์ (menu + action) ที่ใช้ร่วมกันทั้งระบบ
 */

/**
 * action ของเมนู (menu_actions.action_code) — MANAGE ครอบคลุม VIEW เสมอ
 */
export const MENU_ACTION = {
  /** ดูข้อมูลอย่างเดียว */
  VIEW: 'VIEW',
  /** เพิ่ม / แก้ไข / ลบ */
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
  GROUP: '/academic-data/groups',
  MY_EVALUATIONS: '/evaluation/my-evaluations',
  MY_SCORES: '/score/my-scores',
  ORGANIZATION: '/academic-data/organization',
  SCORE_EXPORT: '/score/export',
  STUDENT: '/academic-data/students',
  VIEW_SCORES: '/score/view-scores',
} as const;
