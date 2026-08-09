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
