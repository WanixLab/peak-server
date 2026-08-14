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

const userRefSelect = {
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
  users: { select: userRefSelect },
} satisfies Prisma.studentsSelect;

export type StudentRow = Prisma.studentsGetPayload<{
  select: typeof studentSelect;
}>;
