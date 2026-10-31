import { Prisma } from '@prisma/client';

// menu 1 ตัว (ไว้ประกอบเป็น tree) — เอาข้อมูลที่หน้าบ้านใช้ render เมนู
const menuRefSelect = {
  id: true,
  parent_id: true,
  name: true,
  path: true,
  icon: true,
  sort_order: true,
} satisfies Prisma.menusSelect;

// select ของ menu ทั้ง table (ใช้สร้าง tree + หา ancestor ของ menu ที่ถูก grant)
export const menuTreeSelect = menuRefSelect;
export type MenuTreeRow = Prisma.menusGetPayload<{
  select: typeof menuTreeSelect;
}>;

// ---------------------------------------------------------------------------
// row ที่ได้จาก stored function (prisma/sql/permission-management.sql)
// ---------------------------------------------------------------------------

interface RefRow {
  id: string;
  code: string;
  name: string;
}

/** 1 แถวจาก get_group_permission_list() */
export interface GroupPermissionListRow {
  id: string;
  name: string;
  description: string | null;
  is_system: boolean;
  is_active: boolean;
  status_id: string;
  status_code: string;
  status_name: string;
  total_users: bigint;
  total_menus: bigint;
  total_actions: bigint;
  total_scopes: bigint;
  created_by: string;
  created_at: Date | null;
  updated_by: string | null;
  updated_at: Date | null;
  total_count: bigint;
}

// 1 สมาชิกในกลุ่ม (jsonb `users` ของ get_group_permission_detail)
export interface GroupPermissionUserRow {
  id: string;
  created_by: string;
  created_at: string | null;
  users: {
    id: string;
    username: string;
    name: string;
    email: string;
    profile_url: string | null;
  };
}

// 1 รายการสิทธิ์ menu × action (jsonb `details`)
export interface GroupPermissionDetailRow {
  id: string;
  menu_id: string;
  menu_action_id: string;
  menu_actions: { id: string; action_code: string; description: string | null };
}

// 1 ขอบเขตข้อมูล faculty × department (jsonb `scopes`)
export interface GroupPermissionScopeRow {
  id: string;
  faculty_id: string;
  department_id: string;
  faculties: RefRow;
  departments: RefRow;
}

/** 1 แถวจาก get_group_permission_detail() — ลูก ๆ มาเป็น jsonb */
export interface GroupPermissionRow {
  id: string;
  name: string;
  description: string | null;
  is_system: boolean;
  is_active: boolean;
  status_id: string;
  status_code: string;
  status_name: string;
  users: GroupPermissionUserRow[];
  details: GroupPermissionDetailRow[];
  scopes: GroupPermissionScopeRow[];
  created_by: string;
  created_at: Date | null;
  updated_by: string | null;
  updated_at: Date | null;
}

/** 1 แถวจาก get_user_permission_details() — กลุ่ม × menu action (menu เป็น null ถ้ากลุ่มไม่มีสิทธิ์) */
export interface UserPermissionDetailRow {
  group_permission_id: string;
  group_name: string;
  status_id: string;
  status_code: string;
  status_name: string;
  menu_id: string | null;
  menu_action_id: string | null;
  action_code: string | null;
  action_description: string | null;
}
