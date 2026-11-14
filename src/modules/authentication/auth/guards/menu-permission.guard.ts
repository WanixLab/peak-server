import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { MENU_ACTION, actionsGranting } from '../../../../constants';
import { ownerOf } from '../owner-of';
import { PrismaService } from '../../../../database/prisma.service';
import { AccessScopeService } from '../../access/access-scope.service';
import type { AuthUser } from '../decorators/current-user.decorator';
import {
  MENU_PERMISSION_KEY,
  MenuPermissionRequirement,
} from '../decorators/require-menu-permission.decorator';

/**
 * ตรวจ effective permission ของผู้ใช้จากฐานข้อมูลตาม @RequireMenuPermission()
 *
 * - ต้องวางหลัง JwtAuthGuard (ใช้ req.user จาก session) — ไม่เชื่อสิทธิ์ที่ client ส่งมา
 * - นับเฉพาะ membership / กลุ่มที่ active และกลุ่มสถานะ ACTIVE (กลุ่ม DRAFT ไม่ให้สิทธิ์)
 *   ตรงกับ GroupPermissionService.findByUserId ที่หน้าบ้านใช้ render เมนู
 * - MANAGE ครอบคลุมทุก action, action ใดก็ได้ครอบคลุม VIEW (ดู actionsGranting); ไม่มีสิทธิ์ → 403 ก่อนถึง service จึงไม่มีการเขียนข้อมูล
 * - endpoint ที่ไม่มี @RequireMenuPermission() ผ่านได้ตามเดิม
 */
/** action ที่ทำกับ "ของที่ตัวเองสร้าง" ได้ ถ้าไม่มี action ที่ต้องการตรงๆ */
const OWN_RECORD_FALLBACK: Partial<Record<string, string[]>> = {
  [MENU_ACTION.EDIT]: [MENU_ACTION.CREATE],
  [MENU_ACTION.DELETE]: [MENU_ACTION.CREATE, MENU_ACTION.EDIT],
};

@Injectable()
export class MenuPermissionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
    private readonly access: AccessScopeService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requirement =
      this.reflector.getAllAndOverride<MenuPermissionRequirement>(
        MENU_PERMISSION_KEY,
        [context.getHandler(), context.getClass()],
      );
    if (!requirement) return true;

    const user = context.switchToHttp().getRequest<{ user?: AuthUser }>().user;
    if (!user) throw new UnauthorizedException();

    // SYSTEM_MANAGER ทำได้ทุกอย่าง ไม่ขึ้นกับกลุ่มสิทธิ์
    if ((await this.access.scopeOf(user)).isSystemManager) {
      return true;
    }

    const scope = await this.access.scopeOf(user);
    if (
      await this.hasGrant(
        user,
        requirement.path,
        actionsGranting(requirement.action),
      )
    ) {
      return true;
    }

    // ไม่มี action นั้นตรงๆ แต่ทำกับของที่ตัวเองสร้างได้:
    //   EDIT   ← มี CREATE
    //   DELETE ← มี CREATE หรือ EDIT
    const fallback = OWN_RECORD_FALLBACK[requirement.action];
    if (fallback && requirement.owner) {
      const { kind, param = 'id' } = requirement.owner;
      const id = context
        .switchToHttp()
        .getRequest<{ params?: Record<string, string> }>().params?.[param];
      if (
        id &&
        (await this.hasGrant(user, requirement.path, [
          ...fallback,
          MENU_ACTION.MANAGE,
        ])) &&
        (await ownerOf(this.prisma, kind, id)) === scope.username
      ) {
        return true;
      }
    }

    throw new ForbiddenException(
      'You do not have permission to perform this action',
    );
  }

  /** ผู้ใช้มี action ใดใน `actions` (null = action ใดก็ได้) ในเมนูนั้นไหม */
  private async hasGrant(
    user: AuthUser,
    path: string | readonly string[],
    actions: string[] | null,
  ): Promise<boolean> {
    const grant = await this.prisma.group_permission_details.findFirst({
      where: {
        is_active: true,
        menus: {
          path: { in: typeof path === 'string' ? [path] : [...path] },
          is_active: true,
        },
        menu_actions: {
          is_active: true,
          ...(actions
            ? { action_code: { in: actions, mode: 'insensitive' } }
            : {}),
        },
        group_permissions: {
          is_active: true,
          statuses: { code: 'ACTIVE', is_active: true },
          group_permission_users: {
            some: { user_id: user.userId, is_active: true },
          },
        },
      },
      select: { id: true },
    });
    return Boolean(grant);
  }
}
