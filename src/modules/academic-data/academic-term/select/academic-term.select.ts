import { Prisma } from '@prisma/client';

// ปีการศึกษา 1 ปี = หลายภาคเรียน — คืนมาพร้อมกันเสมอเพราะหน้าบ้านใช้คู่กัน
// (ภาคเรียนไม่มีความหมายเดี่ยว ๆ จึงไม่แยกเป็น endpoint ของตัวเอง)
export const semesterSelect = {
  id: true,
  name: true,
  start_date: true,
  end_date: true,
  is_active: true,
} satisfies Prisma.semestersSelect;

export const academicTermSelect = {
  id: true,
  year: true,
  is_active: true,
  created_by: true,
  created_at: true,
  updated_by: true,
  updated_at: true,
  semesters: {
    where: { is_active: true },
    select: semesterSelect,
    orderBy: { start_date: 'asc' },
  },
} satisfies Prisma.academic_yearsSelect;

export type AcademicTermRow = Prisma.academic_yearsGetPayload<{
  select: typeof academicTermSelect;
}>;

export type SemesterRow = Prisma.semestersGetPayload<{
  select: typeof semesterSelect;
}>;
