import { Prisma } from '@prisma/client';

export const facultySelect = {
  id: true,
  code: true,
  name: true,
  description: true,
  is_active: true,
  created_by: true,
  created_at: true,
  updated_by: true,
  updated_at: true,
} satisfies Prisma.facultiesSelect;

export type FacultyRow = Prisma.facultiesGetPayload<{
  select: typeof facultySelect;
}>;

// ภาควิชา/สาขาใต้คณะ — ฟิลด์เดียวกับ facultySelect (ไม่ต้องแนบคณะซ้ำ)
const facultyDepartmentSelect = facultySelect;

// คณะพร้อมภาควิชาที่ active เรียงแบบเดียวกับ GET /departments (ล่าสุดขึ้นก่อน)
export const facultyWithDepartmentsSelect = {
  ...facultySelect,
  departments: {
    where: { is_active: true },
    select: facultyDepartmentSelect,
    orderBy: { created_at: 'desc' },
  },
} satisfies Prisma.facultiesSelect;

export type FacultyWithDepartmentsRow = Prisma.facultiesGetPayload<{
  select: typeof facultyWithDepartmentsSelect;
}>;
