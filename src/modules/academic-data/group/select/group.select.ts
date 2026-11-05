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

/** สมาชิก 1 คนใน members (jsonb) ของ get_group_list_by_course() / get_group_member_detail() — ไม่มี profile_url */
type GroupFnMember = Omit<GroupCourseMemberRow, 'users'> & {
  users: Omit<GroupCourseMemberRow['users'], 'profile_url'>;
};

/** 1 แถวจาก get_group_list_by_course() / get_group_member_detail() ใน DB */
export interface GroupFnRow extends GroupRow {
  members: GroupFnMember[];
}

/** 1 แถวจาก get_group_member_list() ใน DB */
export interface GroupMemberFnRow {
  id: string;
  group_id: string;
  course_id: string;
  course_code: string;
  course_name: string;
  position: string | null;
  is_active: boolean;
  user_id: string;
  username: string;
  user_name: string;
  user_email: string;
  user_type_id: string;
  user_type_code: string;
  user_type_name: string;
  created_by: string;
  created_at: Date | null;
  updated_by: string | null;
  updated_at: Date | null;
  total_count: bigint;
}
