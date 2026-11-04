import { Prisma } from '@prisma/client';

export const groupSelect = {
  id: true,
  name: true,
  description: true,
  is_active: true,
  created_by: true,
  created_at: true,
  updated_by: true,
  updated_at: true,
} satisfies Prisma.groupsSelect;

export type GroupRow = Prisma.groupsGetPayload<{ select: typeof groupSelect }>;

// สมาชิกกลุ่มผูกกับรายวิชาเสมอ (group_id + user_id + course_id) จึงต้องแนบข้อมูล
// ผู้ใช้ / บทบาท / รายวิชา มาด้วยทุกครั้ง
export const groupMemberSelect = {
  id: true,
  group_id: true,
  course_id: true,
  position: true,
  is_active: true,
  created_by: true,
  created_at: true,
  updated_by: true,
  updated_at: true,
  users: {
    select: {
      id: true,
      username: true,
      name: true,
      email: true,
      profile_url: true,
    },
  },
  user_types: { select: { id: true, code: true, name: true } },
  courses: { select: { id: true, course_code: true, name: true } },
} satisfies Prisma.group_membersSelect;

export type GroupMemberRow = Prisma.group_membersGetPayload<{
  select: typeof groupMemberSelect;
}>;

// สมาชิกของกลุ่มในรายวิชาหนึ่ง — แนบโปรไฟล์นักศึกษาของบัญชีมาด้วย (ถ้ามี)
export const groupCourseMemberSelect = {
  id: true,
  position: true,
  users: {
    select: {
      id: true,
      username: true,
      name: true,
      email: true,
      profile_url: true,
      students: {
        select: { id: true, student_code: true, name: true, is_active: true },
      },
    },
  },
  user_types: { select: { id: true, code: true, name: true } },
} satisfies Prisma.group_membersSelect;

export type GroupCourseMemberRow = Prisma.group_membersGetPayload<{
  select: typeof groupCourseMemberSelect;
}>;
