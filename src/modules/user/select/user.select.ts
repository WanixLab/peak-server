import { Prisma } from '@prisma/client';

// ทุกคอลัมน์ของตาราง users ยกเว้น password (ห้ามส่งออกไปให้ client)
// พร้อม join relation: statuses / user_types / departments (เอาแค่ id, code, name)
export const userSelect = {
  id: true,
  username: true,
  profile_url: true,
  code: true,
  name: true,
  email: true,
  failed_login_attempts: true,
  locked_until: true,
  last_login_at: true,
  password_changed_at: true,
  must_change_password: true,
  is_active: true,
  created_by: true,
  created_at: true,
  updated_by: true,
  updated_at: true,
  statuses: { select: { id: true, code: true, name: true } },
  user_types: { select: { id: true, code: true, name: true } },
  departments: { select: { id: true, code: true, name: true } },
} satisfies Prisma.UserSelect;

// row ที่ได้จาก prisma ตาม userSelect ด้านบน
export type UserRow = Prisma.UserGetPayload<{ select: typeof userSelect }>;
