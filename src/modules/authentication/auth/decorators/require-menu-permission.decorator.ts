import { SetMetadata } from '@nestjs/common';
import type { MenuAction } from '../../../../constants';
import type { OwnerLookup } from '../owner-of';

export const MENU_PERMISSION_KEY = 'menu_permission';

export interface MenuPermissionRequirement {
  /** menus.path ของเมนูที่ต้องมีสิทธิ์ — หลาย path = มีสิทธิ์เมนูใดเมนูหนึ่งก็พอ */
  path: string | readonly string[];
  action: MenuAction;
  /**
   * ข้อมูลที่ endpoint นี้แก้/ลบ — ใช้กับ EDIT และ DELETE
   *  - EDIT: ไม่มี EDIT แต่มี CREATE = แก้ได้เฉพาะของที่ตัวเองสร้าง
   *  - DELETE: ไม่มี DELETE แต่มี CREATE หรือ EDIT = ลบได้เฉพาะของที่ตัวเองสร้าง
   * (ไม่ระบุ = ต้องมี action นั้นตรงๆ)
   */
  owner?: OwnerLookup;
}

/**
 * กำหนดสิทธิ์ menu + action ที่ endpoint ต้องการ (ใช้คู่กับ MenuPermissionGuard)
 *
 * @example
 * @UseGuards(JwtAuthGuard, MenuPermissionGuard)
 * @RequireMenuPermission(MENU_PATH.ACADEMIC_TERM, MENU_ACTION.MANAGE)
 * create() {}
 */
export const RequireMenuPermission = (
  path: string | readonly string[],
  action: MenuAction,
  owner?: OwnerLookup,
) =>
  SetMetadata(MENU_PERMISSION_KEY, {
    path,
    action,
    owner,
  } satisfies MenuPermissionRequirement);
