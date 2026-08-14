import { Prisma } from '@prisma/client';

// อ้างอิงภาควิชา/สถานะแบบย่อ (ไว้แนบไว้ในผลลัพธ์ของรายวิชา)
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

export const courseSelect = {
  id: true,
  department_id: true,
  status_id: true,
  course_code: true,
  name: true,
  description: true,
  assessment_type: true,
  is_active: true,
  created_by: true,
  created_at: true,
  updated_by: true,
  updated_at: true,
  departments: { select: departmentRefSelect },
  statuses: { select: statusRefSelect },
} satisfies Prisma.coursesSelect;

export type CourseRow = Prisma.coursesGetPayload<{
  select: typeof courseSelect;
}>;
