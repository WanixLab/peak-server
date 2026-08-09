import { Prisma } from '@prisma/client';

// เอาเฉพาะ field ที่ใช้แสดงผลของ user ที่อยู่ในกลุ่ม (ไม่เอา password ฯลฯ)
const groupUserSelect = {
  id: true,
  username: true,
  name: true,
  email: true,
  profile_url: true,
} satisfies Prisma.UserSelect;

// menu 1 ตัว (ไว้ประกอบเป็น tree) — เอาข้อมูลที่หน้าบ้านใช้ render เมนู
const menuRefSelect = {
  id: true,
  parent_id: true,
  name: true,
  path: true,
  icon: true,
  sort_order: true,
} satisfies Prisma.menusSelect;

// menu action 1 ตัว (menu function เช่น view / create / edit / delete)
const menuActionRefSelect = {
  id: true,
  action_code: true,
  description: true,
} satisfies Prisma.menu_actionsSelect;

// คณะ/ภาควิชา 1 ตัว (ไว้อ้างอิงใน scope)
const facultyRefSelect = {
  id: true,
  code: true,
  name: true,
} satisfies Prisma.facultiesSelect;

const departmentRefSelect = {
  id: true,
  code: true,
  name: true,
} satisfies Prisma.departmentsSelect;

/**
 * select เต็มของ 1 group permission พร้อม relation ที่จำเป็น:
 *  - statuses            → สถานะของกลุ่ม
 *  - group_permission_users (active) → คนที่อยู่ในกลุ่ม
 *  - group_permission_details (active) → สิทธิ์ระดับ (menu + menu action)
 *  - group_permission_scopes (active) → ขอบเขตข้อมูล (faculty + department)
 */
export const groupPermissionSelect = {
  id: true,
  name: true,
  description: true,
  is_system: true,
  is_active: true,
  created_by: true,
  created_at: true,
  updated_by: true,
  updated_at: true,
  statuses: { select: { id: true, code: true, name: true } },
  group_permission_users: {
    where: { is_active: true },
    orderBy: { created_at: 'asc' },
    select: {
      id: true,
      created_at: true,
      created_by: true,
      users: { select: groupUserSelect },
    },
  },
  group_permission_details: {
    where: { is_active: true },
    select: {
      id: true,
      menu_id: true,
      menu_action_id: true,
      menus: { select: menuRefSelect },
      menu_actions: { select: menuActionRefSelect },
    },
  },
  group_permission_scopes: {
    where: { is_active: true },
    select: {
      id: true,
      faculty_id: true,
      department_id: true,
      faculties: { select: facultyRefSelect },
      departments: { select: departmentRefSelect },
    },
  },
} satisfies Prisma.group_permissionsSelect;

// row ที่ได้จาก prisma ตาม groupPermissionSelect ด้านบน
export type GroupPermissionRow = Prisma.group_permissionsGetPayload<{
  select: typeof groupPermissionSelect;
}>;

// 1 รายการสิทธิ์ (group_permission_details) ตาม select ด้านบน
export type GroupPermissionDetailRow =
  GroupPermissionRow['group_permission_details'][number];

// 1 สมาชิกในกลุ่ม (group_permission_users) ตาม select ด้านบน
export type GroupPermissionUserRow =
  GroupPermissionRow['group_permission_users'][number];

// 1 ขอบเขตข้อมูล (group_permission_scopes) ตาม select ด้านบน
export type GroupPermissionScopeRow =
  GroupPermissionRow['group_permission_scopes'][number];

// select ของ menu ทั้ง table (ใช้สร้าง tree + หา ancestor ของ menu ที่ถูก grant)
export const menuTreeSelect = menuRefSelect;
export type MenuTreeRow = Prisma.menusGetPayload<{
  select: typeof menuTreeSelect;
}>;
