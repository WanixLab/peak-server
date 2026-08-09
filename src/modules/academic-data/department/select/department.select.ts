import { Prisma } from '@prisma/client';

// อ้างอิงคณะแบบย่อ (ไว้แนบไว้ในผลลัพธ์ของภาควิชา)
const facultyRefSelect = {
  id: true,
  code: true,
  name: true,
} satisfies Prisma.facultiesSelect;

export const departmentSelect = {
  id: true,
  faculty_id: true,
  code: true,
  name: true,
  description: true,
  is_active: true,
  created_by: true,
  created_at: true,
  updated_by: true,
  updated_at: true,
  faculties: { select: facultyRefSelect },
} satisfies Prisma.departmentsSelect;

export type DepartmentRow = Prisma.departmentsGetPayload<{
  select: typeof departmentSelect;
}>;
