/**
 * ค่าคงที่เกี่ยวกับ auth ที่ใช้ร่วมกันทั้งระบบ
 *
 * เก็บ "magic string" ไว้ที่เดียว — เรียกใช้ผ่านค่าคงที่แทนการพิมพ์ string ตรง ๆ
 * เพื่อกันพิมพ์ผิด, ได้ autocomplete, และดูได้ทันทีว่าทั้งระบบมีค่าอะไรบ้าง
 */

/**
 * การกระทำที่บันทึกลงตาราง user_auth_logs (คอลัมน์ `action`)
 */
export const AUTH_ACTION = {
  /** เข้าสู่ระบบสำเร็จ */
  LOGIN_SUCCESS: 'LOGIN_SUCCESS',
  /** เข้าสู่ระบบไม่สำเร็จ */
  LOGIN_FAILED: 'LOGIN_FAILED',
  /** บัญชีถูกล็อก (โดย admin หรือใส่รหัสผิดครบ) */
  ACCOUNT_LOCKED: 'ACCOUNT_LOCKED',
  /** ปลดล็อกบัญชี */
  ACCOUNT_UNLOCKED: 'ACCOUNT_UNLOCKED',
} as const;
export type AuthAction = (typeof AUTH_ACTION)[keyof typeof AUTH_ACTION];

/**
 * เหตุผลที่ login ไม่สำเร็จ (บันทึกใน user_auth_logs.`fail_reason`)
 */
export const AUTH_FAIL_REASON = {
  /** ไม่พบผู้ใช้จาก username/email ที่กรอกมา */
  USER_NOT_FOUND: 'USER_NOT_FOUND',
  /** บัญชีถูกปิดใช้งาน (is_active = false) */
  INACTIVE: 'INACTIVE',
  /** รหัสผ่านไม่ถูกต้อง */
  BAD_PASSWORD: 'BAD_PASSWORD',
} as const;
export type AuthFailReason =
  (typeof AUTH_FAIL_REASON)[keyof typeof AUTH_FAIL_REASON];

/**
 * เหตุผลที่ session ถูกยกเลิก (บันทึกใน user_sessions.`revoked_reason`)
 */
export const SESSION_REVOKE_REASON = {
  /** ผู้ใช้กด logout เอง */
  LOGOUT: 'LOGOUT',
  /** ถูกเตะออกเพราะมี login ใหม่ (single session) */
  NEW_LOGIN: 'NEW_LOGIN',
  /** ตั้งรหัสผ่านใหม่ผ่านลิงก์ลืมรหัสผ่าน */
  PASSWORD_RESET: 'PASSWORD_RESET',
} as const;
export type SessionRevokeReason =
  (typeof SESSION_REVOKE_REASON)[keyof typeof SESSION_REVOKE_REASON];
