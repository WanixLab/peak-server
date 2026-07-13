import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { nowLocal } from '../../common/time.util';
import { AUDIT_ACTOR_TYPE, AUDIT_EVENT } from '../../constants';
import { PrismaService } from '../../database/prisma.service';
import { ServiceResponse } from '../../response';
import { AuthUser } from '../auth/decorators/current-user.decorator';
import { AuditLogService } from '../audit-log/audit-log.service';
import { CreateGroupPermissionDto } from './dto/create-group-permission.dto';
import { GroupPermissionMenusDto } from './dto/group-permission-menus.dto';
import { GroupPermissionUsersDto } from './dto/group-permission-users.dto';
import { UpdateGroupPermissionDto } from './dto/update-group-permission.dto';
import {
  GroupMenuNodeModel,
  GroupPermissionModel,
  UserPermissionModel,
} from './entity/group-permission.model';
import {
  MenuActionPair,
  SyncResult,
} from './interface/group-permission.interface';
import {
  toGroupPermissionModel,
  toMenuCatalogTree,
  toUserPermissionModel,
} from './mapper/group-permission.mapper';
import {
  groupPermissionSelect,
  menuTreeSelect,
  MenuTreeRow,
} from './select/group-permission.select';

@Injectable()
export class GroupPermissionService {
  constructor(
    private readonly prisma: PrismaService,
    // inject ได้เลยเพราะ AuditLogModule เป็น @Global
    private readonly auditLog: AuditLogService,
  ) {}

  // ==========================================================================
  // Read — รายการ / รายละเอียด
  // ==========================================================================

  /** 1) รายการ group permission ทั้งหมด (พร้อม users, menus tree, summary) */
  async findAll(): Promise<ServiceResponse<GroupPermissionModel[]>> {
    const [rows, menus] = await Promise.all([
      this.prisma.group_permissions.findMany({
        where: { is_active: true },
        orderBy: [{ is_system: 'desc' }, { code: 'asc' }],
        select: groupPermissionSelect,
      }),
      this.loadMenus(),
    ]);

    return ServiceResponse.ok(
      rows.map((row) => toGroupPermissionModel(row, menus)),
      'Group permissions retrieved successfully',
    );
  }

  /** 2) group permission รายตัว (เน้น menu → menu function ครบถ้วน) */
  async findOne(id: string): Promise<ServiceResponse<GroupPermissionModel>> {
    const model = await this.getFullModel(id);
    return ServiceResponse.ok(model, 'Group permission retrieved successfully');
  }

  /**
   * 9) สิทธิ์รวมของ user 1 คน (รวมทุกกลุ่มที่สังกัด)
   * ไว้ตอน login → หน้าบ้านเอาไป render เมนู + เช็คว่าทำอะไรได้บ้าง
   */
  async findByUserId(
    userId: string,
  ): Promise<ServiceResponse<UserPermissionModel>> {
    await this.ensureUserExists(userId);

    // ดึงเฉพาะ membership ที่ active และกลุ่มยัง active
    const memberships = await this.prisma.group_permission_users.findMany({
      where: {
        user_id: userId,
        is_active: true,
        group_permissions: { is_active: true },
      },
      select: {
        group_permissions: {
          select: {
            id: true,
            code: true,
            name: true,
            group_permission_details: {
              where: { is_active: true },
              select: {
                menu_id: true,
                menu_actions: {
                  select: { id: true, acl_action: true, description: true },
                },
              },
            },
          },
        },
      },
    });

    const groups = memberships.map((m) => ({
      id: m.group_permissions.id,
      code: m.group_permissions.code,
      name: m.group_permissions.name,
    }));
    const details = memberships.flatMap(
      (m) => m.group_permissions.group_permission_details,
    );

    const menus = await this.loadMenus();
    return ServiceResponse.ok(
      toUserPermissionModel(userId, groups, details, menus),
      'User permissions retrieved successfully',
    );
  }

  /** เมนูทั้งหมด (+ ทุก action) จัดเป็น tree → ให้หน้าบ้านใช้ตอนเลือกตั้งสิทธิ์ */
  async availableMenus(): Promise<ServiceResponse<GroupMenuNodeModel[]>> {
    const menus = await this.prisma.menus.findMany({
      where: { is_active: true },
      select: {
        ...menuTreeSelect,
        menu_actions: {
          where: { is_active: true },
          select: { id: true, acl_action: true, description: true },
        },
      },
    });

    return ServiceResponse.ok(
      toMenuCatalogTree(menus),
      'Menu catalog retrieved successfully',
    );
  }

  // ==========================================================================
  // Write — สร้าง / แก้ไข / ลบ กลุ่ม
  // ==========================================================================

  /** 3) สร้าง group permission */
  async create(
    dto: CreateGroupPermissionDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<GroupPermissionModel>> {
    const created = await this.auditLog.track(
      {
        ...AUDIT_EVENT.GROUP_PERMISSION_CREATED,
        description: `code=${dto.code}, name=${dto.name}`,
        actor: this.actorOf(actor),
      },
      async () => {
        // code ต้องไม่ซ้ำ (มี unique constraint ที่ DB ด้วย — เช็คก่อนเพื่อ error สวย)
        const existing = await this.prisma.group_permissions.findUnique({
          where: { code: dto.code },
          select: { id: true },
        });
        if (existing) {
          throw new BadRequestException('Group permission code already exists');
        }
        return this.prisma.group_permissions.create({
          data: {
            code: dto.code,
            name: dto.name,
            description: dto.description ?? null,
            status_id: dto.status_id,
            is_system: dto.is_system ?? false,
            is_active: dto.is_active ?? true,
            created_by: actor.username,
            created_at: nowLocal(),
          },
          select: { id: true },
        });
      },
      (result) => result.id,
    );

    return ServiceResponse.created(
      await this.getFullModel(created.id),
      'Group permission created successfully',
    );
  }

  /** 4) แก้ไข group permission */
  async update(
    id: string,
    dto: UpdateGroupPermissionDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<GroupPermissionModel>> {
    await this.auditLog.track(
      {
        ...AUDIT_EVENT.GROUP_PERMISSION_UPDATED,
        entityId: id,
        actor: this.actorOf(actor),
        changes: Object.entries(dto).map(([field, value]) => ({
          field,
          newValue: value == null ? null : String(value),
        })),
      },
      async () => {
        await this.ensureExists(id);
        // ถ้าจะเปลี่ยน code ต้องไม่ชนกับกลุ่มอื่น
        if (dto.code) {
          const clash = await this.prisma.group_permissions.findUnique({
            where: { code: dto.code },
            select: { id: true },
          });
          if (clash && clash.id !== id) {
            throw new BadRequestException(
              'Group permission code already exists',
            );
          }
        }
        return this.prisma.group_permissions.update({
          where: { id },
          data: {
            ...dto,
            updated_at: nowLocal(),
            updated_by: actor.username,
          },
          select: { id: true },
        });
      },
    );

    return ServiceResponse.ok(
      await this.getFullModel(id),
      'Group permission updated successfully',
    );
  }

  /** ลบ (soft delete) group permission — กลุ่มระบบลบไม่ได้ */
  async remove(id: string, actor: AuthUser): Promise<ServiceResponse<null>> {
    await this.auditLog.track(
      {
        ...AUDIT_EVENT.GROUP_PERMISSION_DELETED,
        entityId: id,
        actor: this.actorOf(actor),
      },
      async () => {
        const group = await this.ensureExists(id);
        if (group.is_system) {
          throw new ForbiddenException('System group cannot be deleted');
        }
        return this.prisma.group_permissions.update({
          where: { id },
          data: {
            is_active: false,
            updated_at: nowLocal(),
            updated_by: actor.username,
          },
          select: { id: true },
        });
      },
    );

    return ServiceResponse.empty('Group permission deleted successfully');
  }

  // ==========================================================================
  // Write — สมาชิกในกลุ่ม (group_permission_users)
  // ==========================================================================

  /** 5) เพิ่มคนเข้ากลุ่ม — append เฉพาะคนที่ยังไม่อยู่ (คนเดิมคงไว้) */
  async addUsers(
    id: string,
    dto: GroupPermissionUsersDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<GroupPermissionModel>> {
    await this.auditLog.track(
      {
        ...AUDIT_EVENT.GROUP_PERMISSION_USERS_UPDATED,
        entityId: id,
        actor: this.actorOf(actor),
        description: `add members: ${dto.user_ids.length} requested`,
      },
      async () => {
        await this.ensureExists(id);
        await this.ensureUsersExist(dto.user_ids);

        const current = await this.currentMemberIds(id);
        const toAdd = dto.user_ids.filter((uid) => !current.has(uid));

        if (toAdd.length) {
          await this.prisma.group_permission_users.createMany({
            data: toAdd.map((uid) => ({
              user_id: uid,
              group_permission_id: id,
              created_by: actor.username,
              created_at: nowLocal(),
            })),
          });
        }
        return { added: toAdd.length };
      },
    );

    return ServiceResponse.ok(
      await this.getFullModel(id),
      'Members added successfully',
    );
  }

  /**
   * 6) sync คนในกลุ่ม — ส่งมาเท่าไหร่ = คนในกลุ่มเท่านั้น
   * id ที่เคยอยู่แต่ไม่ส่งมา = เอาออกจากกลุ่ม
   */
  async syncUsers(
    id: string,
    dto: GroupPermissionUsersDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<GroupPermissionModel>> {
    await this.auditLog.track(
      {
        ...AUDIT_EVENT.GROUP_PERMISSION_USERS_UPDATED,
        entityId: id,
        actor: this.actorOf(actor),
      },
      async (): Promise<SyncResult> => {
        await this.ensureExists(id);
        await this.ensureUsersExist(dto.user_ids);

        const desired = new Set(dto.user_ids);
        const currentRows = await this.prisma.group_permission_users.findMany({
          where: { group_permission_id: id, is_active: true },
          select: { id: true, user_id: true },
        });

        const currentIds = new Set(currentRows.map((r) => r.user_id));
        const removeRowIds = currentRows
          .filter((r) => !desired.has(r.user_id))
          .map((r) => r.id);
        const toAdd = dto.user_ids.filter((uid) => !currentIds.has(uid));

        const ops: Prisma.PrismaPromise<unknown>[] = [];
        if (removeRowIds.length) {
          ops.push(
            this.prisma.group_permission_users.deleteMany({
              where: { id: { in: removeRowIds } },
            }),
          );
        }
        if (toAdd.length) {
          ops.push(
            this.prisma.group_permission_users.createMany({
              data: toAdd.map((uid) => ({
                user_id: uid,
                group_permission_id: id,
                created_by: actor.username,
                created_at: nowLocal(),
              })),
            }),
          );
        }
        if (ops.length) await this.prisma.$transaction(ops);

        return {
          added: toAdd.length,
          removed: removeRowIds.length,
          kept: currentIds.size - removeRowIds.length,
        };
      },
    );

    return ServiceResponse.ok(
      await this.getFullModel(id),
      'Members synced successfully',
    );
  }

  // ==========================================================================
  // Write — เมนู/สิทธิ์ของกลุ่ม (group_permission_details)
  // ==========================================================================

  /** 7) เพิ่มเมนูเข้ากลุ่ม — append เฉพาะคู่ (menu, action) ที่ยังไม่มี */
  async addMenus(
    id: string,
    dto: GroupPermissionMenusDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<GroupPermissionModel>> {
    const pairs = this.expandMenuPairs(dto);

    await this.auditLog.track(
      {
        ...AUDIT_EVENT.GROUP_PERMISSION_MENUS_UPDATED,
        entityId: id,
        actor: this.actorOf(actor),
        description: `add permissions: ${pairs.length} requested`,
      },
      async () => {
        await this.ensureExists(id);
        await this.ensureMenuPairsValid(pairs);

        const current = await this.currentPermissionKeys(id);
        const toAdd = pairs.filter((p) => !current.has(this.pairKey(p)));

        if (toAdd.length) {
          await this.prisma.group_permission_details.createMany({
            data: toAdd.map((p) => ({
              group_permission_id: id,
              menu_id: p.menu_id,
              menu_action_id: p.menu_action_id,
              created_by: actor.username,
              created_at: nowLocal(),
            })),
          });
        }
        return { added: toAdd.length };
      },
    );

    return ServiceResponse.ok(
      await this.getFullModel(id),
      'Menu permissions added successfully',
    );
  }

  /**
   * 8) sync เมนูในกลุ่ม — ส่งมาเท่าไหร่ = สิทธิ์ในกลุ่มเท่านั้น
   * คู่ (menu, action) ที่เคยมีแต่ไม่ส่งมา = เอาออก
   */
  async syncMenus(
    id: string,
    dto: GroupPermissionMenusDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<GroupPermissionModel>> {
    const pairs = this.expandMenuPairs(dto);

    await this.auditLog.track(
      {
        ...AUDIT_EVENT.GROUP_PERMISSION_MENUS_UPDATED,
        entityId: id,
        actor: this.actorOf(actor),
      },
      async (): Promise<SyncResult> => {
        await this.ensureExists(id);
        await this.ensureMenuPairsValid(pairs);

        const desiredKeys = new Set(pairs.map((p) => this.pairKey(p)));
        const currentRows = await this.prisma.group_permission_details.findMany(
          {
            where: { group_permission_id: id, is_active: true },
            select: { id: true, menu_id: true, menu_action_id: true },
          },
        );

        const currentKeys = new Set(currentRows.map((r) => this.pairKey(r)));
        const removeRowIds = currentRows
          .filter((r) => !desiredKeys.has(this.pairKey(r)))
          .map((r) => r.id);
        const toAdd = pairs.filter((p) => !currentKeys.has(this.pairKey(p)));

        const ops: Prisma.PrismaPromise<unknown>[] = [];
        if (removeRowIds.length) {
          ops.push(
            this.prisma.group_permission_details.deleteMany({
              where: { id: { in: removeRowIds } },
            }),
          );
        }
        if (toAdd.length) {
          ops.push(
            this.prisma.group_permission_details.createMany({
              data: toAdd.map((p) => ({
                group_permission_id: id,
                menu_id: p.menu_id,
                menu_action_id: p.menu_action_id,
                created_by: actor.username,
                created_at: nowLocal(),
              })),
            }),
          );
        }
        if (ops.length) await this.prisma.$transaction(ops);

        return {
          added: toAdd.length,
          removed: removeRowIds.length,
          kept: currentKeys.size - removeRowIds.length,
        };
      },
    );

    return ServiceResponse.ok(
      await this.getFullModel(id),
      'Menu permissions synced successfully',
    );
  }

  // ==========================================================================
  // helpers
  // ==========================================================================

  // actor สำหรับ audit log
  private actorOf(actor: AuthUser) {
    return {
      id: actor.userId,
      name: actor.username,
      type: AUDIT_ACTOR_TYPE.USER,
    };
  }

  // ดึงเมนู active ทั้งหมด (id, parent_id, name, path, icon, sort_order)
  // ใช้สร้าง tree + หา ancestor ของเมนูที่ถูก grant
  private loadMenus(): Promise<MenuTreeRow[]> {
    return this.prisma.menus.findMany({
      where: { is_active: true },
      select: menuTreeSelect,
    });
  }

  // ดึง group + map เป็น model เต็ม (ใช้ทั้ง findOne และหลัง mutation)
  private async getFullModel(id: string): Promise<GroupPermissionModel> {
    const [row, menus] = await Promise.all([
      this.prisma.group_permissions.findFirst({
        where: { id },
        select: groupPermissionSelect,
      }),
      this.loadMenus(),
    ]);
    if (!row) {
      throw new NotFoundException('Group permission not found');
    }
    return toGroupPermissionModel(row, menus);
  }

  // เช็คว่ากลุ่มมีอยู่จริง (คืน is_system ไว้ใช้ตรวจสิทธิ์)
  private async ensureExists(
    id: string,
  ): Promise<{ id: string; is_system: boolean }> {
    const group = await this.prisma.group_permissions.findUnique({
      where: { id },
      select: { id: true, is_system: true },
    });
    if (!group) {
      throw new NotFoundException('Group permission not found');
    }
    return group;
  }

  private async ensureUserExists(userId: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }
  }

  // ทุก user id ที่ส่งมาต้องมีอยู่จริง ไม่งั้น 400 พร้อมบอกตัวที่หาย
  private async ensureUsersExist(userIds: string[]): Promise<void> {
    if (!userIds.length) return;
    const found = await this.prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true },
    });
    const foundIds = new Set(found.map((u) => u.id));
    const missing = userIds.filter((uid) => !foundIds.has(uid));
    if (missing.length) {
      throw new BadRequestException(
        `Unknown user id(s): ${missing.join(', ')}`,
      );
    }
  }

  // สมาชิกปัจจุบัน (user_id) ที่ active
  private async currentMemberIds(id: string): Promise<Set<string>> {
    const rows = await this.prisma.group_permission_users.findMany({
      where: { group_permission_id: id, is_active: true },
      select: { user_id: true },
    });
    return new Set(rows.map((r) => r.user_id));
  }

  // สิทธิ์ปัจจุบัน (menu:action) ที่ active
  private async currentPermissionKeys(id: string): Promise<Set<string>> {
    const rows = await this.prisma.group_permission_details.findMany({
      where: { group_permission_id: id, is_active: true },
      select: { menu_id: true, menu_action_id: true },
    });
    return new Set(rows.map((r) => this.pairKey(r)));
  }

  // แตก dto.menus (menu + array actions) → คู่ (menu, action) แบบ flat + dedupe
  private expandMenuPairs(dto: GroupPermissionMenusDto): MenuActionPair[] {
    const seen = new Set<string>();
    const pairs: MenuActionPair[] = [];
    for (const item of dto.menus) {
      for (const actionId of item.menu_action_ids) {
        const pair = { menu_id: item.menu_id, menu_action_id: actionId };
        const key = this.pairKey(pair);
        if (!seen.has(key)) {
          seen.add(key);
          pairs.push(pair);
        }
      }
    }
    return pairs;
  }

  // ตรวจว่า action มีจริง และเป็นของ menu ที่ระบุจริง (กัน FK พัง/ผูกผิดเมนู)
  private async ensureMenuPairsValid(pairs: MenuActionPair[]): Promise<void> {
    if (!pairs.length) return;
    const actionIds = [...new Set(pairs.map((p) => p.menu_action_id))];
    const actions = await this.prisma.menu_actions.findMany({
      where: { id: { in: actionIds } },
      select: { id: true, menu_id: true },
    });
    const actionMenu = new Map(actions.map((a) => [a.id, a.menu_id]));

    for (const p of pairs) {
      const menuId = actionMenu.get(p.menu_action_id);
      if (!menuId) {
        throw new BadRequestException(
          `Unknown menu action id: ${p.menu_action_id}`,
        );
      }
      if (menuId !== p.menu_id) {
        throw new BadRequestException(
          `Menu action ${p.menu_action_id} does not belong to menu ${p.menu_id}`,
        );
      }
    }
  }

  // key ของคู่สิทธิ์ ไว้เทียบ add/remove
  private pairKey(p: { menu_id: string; menu_action_id: string }): string {
    return `${p.menu_id}:${p.menu_action_id}`;
  }
}
