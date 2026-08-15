import { Prisma } from '@prisma/client';

// เมนูแม่แบบย่อ (แนบไว้ในผลลัพธ์ของเมนูลูก เพื่อไม่ต้องยิงถามซ้ำ)
const parentMenuRefSelect = {
  id: true,
  name: true,
  path: true,
} satisfies Prisma.menusSelect;

export const menuSelect = {
  id: true,
  parent_id: true,
  name: true,
  path: true,
  icon: true,
  sort_order: true,
  is_active: true,
  created_by: true,
  created_at: true,
  updated_by: true,
  updated_at: true,
  menus: { select: parentMenuRefSelect },
} satisfies Prisma.menusSelect;

export type MenuRow = Prisma.menusGetPayload<{ select: typeof menuSelect }>;
