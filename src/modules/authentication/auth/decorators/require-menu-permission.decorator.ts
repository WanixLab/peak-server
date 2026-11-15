import { SetMetadata } from '@nestjs/common';
import type { MenuAction } from '../../../../constants';

export const MENU_PERMISSION_KEY = 'menu_permission';

export interface MenuPermissionRequirement {
  /** menus.path ของเมนูที่ต้องมีสิทธิ์ — หลาย path = มีสิทธิ์เมนูใดเมนูหนึ่งก็พอ */
  path: string | readonly string[];
  action: MenuAction;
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
) =>
  SetMetadata(MENU_PERMISSION_KEY, {
    path,
    action,
  } satisfies MenuPermissionRequirement);
