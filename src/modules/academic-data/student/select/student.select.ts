import { Prisma } from '@prisma/client';

// อ้างอิงภาควิชา/สถานะ/บัญชีผู้ใช้แบบย่อ (ไว้แนบไว้ในผลลัพธ์ของนักศึกษา)
const departmentRefSelect = {
  id: true,
  code: true,
  name: true,
} satisfies Prisma.departmentsSelect;

const statusRefSelect = {
  id: true,
  code: true,
  name: true,
} satisfies Prisma.statusesSelect;

export const userRefSelect = {
  id: true,
  username: true,
  name: true,
  email: true,
} satisfies Prisma.UserSelect;

export const studentSelect = {
  id: true,
  user_id: true,
  department_id: true,
  status_id: true,
  student_code: true,
  name: true,
  admission_year: true,
  is_active: true,
  created_by: true,
  created_at: true,
  updated_by: true,
  updated_at: true,
  departments: { select: departmentRefSelect },
  statuses: { select: statusRefSelect },
  users: {
    select: {
      ...userRefSelect,
      // กลุ่มที่บัญชีนี้สังกัด (ผ่าน group_members) — แหล่งเดียวกับหน้ากลุ่ม/ทีม
      group_members: {
        where: {
          is_active: true,
          groups: { is_active: true },
          courses: { is_active: true },
        },
        select: {
          position: true,
          groups: { select: { id: true, name: true } },
          courses: { select: { id: true, course_code: true, name: true } },
          user_types: { select: { code: true, name: true } },
        },
        orderBy: { created_at: 'asc' },
      },
    },
  },
} satisfies Prisma.studentsSelect;

export type StudentRow = Prisma.studentsGetPayload<{
  select: typeof studentSelect;
}>;
