import { Prisma } from '@prisma/client';

export const statusSelect = {
  id: true,
  code: true,
  name: true,
  description: true,
  is_active: true,
  created_by: true,
  created_at: true,
  updated_by: true,
  updated_at: true,
} satisfies Prisma.statusesSelect;

export type StatusRow = Prisma.statusesGetPayload<{
  select: typeof statusSelect;
}>;
