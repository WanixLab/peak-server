import { resolveStatusCodes } from '../../../common/resolve-status-codes';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';
import { nowLocal } from '../../../common/time.util';
import { AUDIT_ACTOR_TYPE, AUDIT_EVENT, MENU_ACTION } from '../../../constants';
import { PrismaService } from '../../../database/prisma.service';
import { ServiceResponse } from '../../../response';
import { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import {
  ADMIN_USER_TYPE,
  AccessScopeService,
} from '../../authentication/access/access-scope.service';
import { AuditLogService } from '../../activity-logs/audit-log/audit-log.service';
import { CreateGroupPermissionDto } from './dto/create-group-permission.dto';
import { GroupPermissionMenusDto } from './dto/group-permission-menus.dto';
import { GroupPermissionScopesDto } from './dto/group-permission-scopes.dto';
import { GroupPermissionUsersDto } from './dto/group-permission-users.dto';
import { UpdateGroupPermissionDto } from './dto/update-group-permission.dto';
import {
  GroupMenuNodeModel,
  GroupPermissionModel,
  PagedGroupPermissionModel,
  UserPermissionModel,
} from './entity/group-permission.model';
import {
  toGroupPermissionListItemModel,
  toGroupPermissionModel,
  toMenuCatalogTree,
  toUserPermissionModel,
} from './mapper/group-permission.mapper';
import {
  GroupPermissionListRow,
  GroupPermissionRow,
  menuTreeSelect,
  MenuTreeRow,
  UserPermissionDetailRow,
} from './select/group-permission.select';
import { auditChanges } from '../../activity-logs/audit-log/utils/audit-diff.util';

/** อายุของ cache เมนูทั้งระบบ (ms) */
const MENU_CACHE_TTL_MS = 60_000;

@Injectable()
export class GroupPermissionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessScopeService,
    // inject ได้เลยเพราะ AuditLogModule เป็น @Global
    private readonly auditLog: AuditLogService,
  ) {}

  // ==========================================================================
  // Read — รายการ / รายละเอียด
  // ==========================================================================

  /** 1) รายการ group permission (พร้อม users, menus tree, summary) + แบ่งหน้า/ค้นหา */
  async findAll(
    query: PaginationQueryDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<PagedGroupPermissionModel>> {
    const filters = Prisma.sql`search_keyword => ${query.keyword ?? null}::text`;
    const rows = await this.prisma.$queryRaw<GroupPermissionListRow[]>`
      SELECT * FROM get_group_permission_list(
        ${filters},
        sort_by        => ${query.sort_field ?? 'created_at'}::text,
        sort_direction => ${query.sort_field ? query.sort_dir : 'desc'}::text,
        page_index => ${query.page}::int,
        page_size  => ${query.page_size}::int
      )`;
    let total_count = Number(rows[0]?.total_count ?? 0);
    if (!rows.length && query.page > 0) {
      // เลยหน้าสุดท้าย: ยังต้องตอบจำนวนจริงกลับไป
      const [first] = await this.prisma.$queryRaw<{ total_count: bigint }[]>`
        SELECT total_count FROM get_group_permission_list(${filters}, page_size => 1)`;
      total_count = Number(first?.total_count ?? 0);
    }

    return ServiceResponse.ok(
      {
        items: await this.withAccess(
          rows.map(toGroupPermissionListItemModel),
          actor,
        ),
        total_count,
      },
      'Group permissions retrieved successfully',
    );
  }

  /** 2) group permission รายตัว (เน้น menu → menu function ครบถ้วน) */
  async findOne(
    id: string,
    actor: AuthUser,
  ): Promise<ServiceResponse<GroupPermissionModel>> {
    const [model] = await this.withAccess([await this.getFullModel(id)], actor);
    return ServiceResponse.ok(model, 'Group permission retrieved successfully');
  }

  /**
   * 9) สิทธิ์รวมของ user 1 คน (รวมทุกกลุ่มที่สังกัด)
   * ไว้ตอน login → หน้าบ้านเอาไป render เมนู + เช็คว่าทำอะไรได้บ้าง
   */
  async findByUserId(
    userId: string,
  ): Promise<ServiceResponse<UserPermissionModel>> {
    // เมนูของผู้ใช้ต้องมาจาก membership ที่ active และกลุ่มที่เปิดใช้งาน
    // พร้อมสถานะ ACTIVE เท่านั้น กลุ่ม DRAFT/สถานะอื่นต้องไม่รั่วเข้า menu tree
    // ทุกหน้าต้องรอ endpoint นี้ จึงยิง 3 query พร้อมกันแทนการรอทีละตัว
    const [user, rows, menus, account] = await Promise.all([
      this.ensureUserExists(userId),
      this.prisma.$queryRaw<UserPermissionDetailRow[]>`
        SELECT * FROM get_user_permission_details(${userId}::uuid)`,
      this.loadMenus(),
      this.prisma.user.findUnique({
        where: { id: userId },
        select: {
          user_types: { select: { code: true } },
          group_permission_users: {
            where: {
              is_active: true,
              group_permissions: {
                is_active: true,
                statuses: { code: 'ACTIVE', is_active: true },
              },
            },
            select: {
              group_permissions: {
                select: {
                  is_full_access: true,
                  group_permission_scopes: {
                    where: { is_active: true },
                    select: { department_id: true, faculty_id: true },
                  },
                },
              },
            },
          },
        },
      }),
    ]);
    const userType = account?.user_types.code.toUpperCase() ?? '';
    const isSystemManager = userType === 'SYSTEM_MANAGER';
    const memberships = account?.group_permission_users ?? [];
    const scopes = memberships.flatMap(
      (m) => m.group_permissions.group_permission_scopes,
    );
    const dataScope = {
      // ต้องตรงกับ AccessScopeService.isAdmin
      all:
        isSystemManager ||
        userType === ADMIN_USER_TYPE ||
        memberships.some((m) => m.group_permissions.is_full_access),
      department_ids: [...new Set(scopes.map((s) => s.department_id))],
      faculty_ids: [...new Set(scopes.map((s) => s.faculty_id))],
    };

    const groups = [
      ...new Map(
        rows.map((r) => [
          r.group_permission_id,
          {
            id: r.group_permission_id,
            name: r.group_name,
            status: {
              id: r.status_id,
              code: r.status_code,
              name: r.status_name,
            },
          },
        ]),
      ).values(),
    ];
    // SYSTEM_MANAGER ได้ทุกเมนู ทุก action โดยไม่ต้องอยู่ในกลุ่มสิทธิ์
    const allActions = isSystemManager
      ? await this.prisma.menu_actions.findMany({
          where: { is_active: true },
          select: { id: true, action_code: true, description: true },
        })
      : [];
    const details = isSystemManager
      ? menus.flatMap((m) =>
          allActions.map((a) => ({ menu_id: m.id, menu_actions: a })),
        )
      : rows.flatMap((r) =>
          r.menu_id && r.menu_action_id && r.action_code
            ? [
                {
                  menu_id: r.menu_id,
                  menu_actions: {
                    id: r.menu_action_id,
                    action_code: r.action_code,
                    description: r.action_description,
                  },
                },
              ]
            : [],
        );

    return ServiceResponse.ok(
      {
        ...toUserPermissionModel(
          user.id,
          user.username,
          groups,
          details,
          menus,
        ),
        user_type: userType,
        is_system_manager: isSystemManager,
        data_scope: dataScope,
      },
      'User permissions retrieved successfully',
    );
  }

  /**
   * เมนูทั้งหมด (+ ทุก action) จัดเป็น tree → ให้หน้าบ้านใช้ตอนเลือกตั้งสิทธิ์
   *
   * menu_actions เป็น catalog กลางของทั้งระบบ (ไม่ผูกกับเมนูใดเมนูหนึ่ง) จึงอ่านมาชุดเดียว
   * แล้วแนบให้ทุกเมนูเหมือนกัน
   */
  async availableMenus(): Promise<ServiceResponse<GroupMenuNodeModel[]>> {
    const [menus, actions] = await Promise.all([
      this.prisma.menus.findMany({
        where: { is_active: true },
        select: menuTreeSelect,
      }),
      this.prisma.menu_actions.findMany({
        where: { is_active: true },
        select: { id: true, action_code: true, description: true },
      }),
    ]);

    return ServiceResponse.ok(
      toMenuCatalogTree(
        // ทุกเมนูเลือกได้ทุก action เรียงตาม MENU_ACTION
        menus.map((menu) => ({
          ...menu,
          menu_actions: [...actions].sort(
            (a, b) => actionRank(a.action_code) - actionRank(b.action_code),
          ),
        })),
      ),
      'Menu catalog retrieved successfully',
    );
  }

  // ==========================================================================
  // Write — สร้าง / แก้ไข / ลบ กลุ่ม
  // ==========================================================================

  /**
   * 3) สร้าง group permission — รับ users/menus/scopes เริ่มต้นมาพร้อมกันได้ (ทั้งหมด optional)
   * ทุก insert (กลุ่ม + สมาชิก + สิทธิ์เมนู + ขอบเขต) อยู่ใน DB transaction เดียว
   * ถ้าตัวใดตัวหนึ่ง fail (เช่นอ้าง id ที่ไม่มีจริงหลุดผ่าน validate มา) จะ rollback ทั้งหมด
   * ไม่เหลือกลุ่มค้างแบบข้อมูลไม่ครบ
   */
  async create(
    input: CreateGroupPermissionDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<GroupPermissionModel>> {
    await this.assertNotSelfEscalation(actor, null, input.user_ids, input);
    const dto = await resolveStatusCodes(this.prisma, input);
    await this.ensureStatusExists(dto.status_id);

    const userIds = dto.user_ids ?? [];
    const menuPairs = dto.menus
      ? this.expandMenuPairs({ menus: dto.menus })
      : [];
    const scopePairs = dto.scopes ?? [];

    // validate ทุกอย่างก่อนเปิด transaction — fail เร็ว ไม่เปิด transaction เปล่า ๆ
    await Promise.all([
      this.ensureUsersExist(userIds),
      this.ensureMenuPairsValid(menuPairs),
      this.ensureScopePairsValid(scopePairs),
    ]);

    const created = await this.auditLog.track(
      {
        ...AUDIT_EVENT.GROUP_PERMISSION_CREATED,
        description:
          `name=${dto.name}, users=${userIds.length}, ` +
          `menu_pairs=${menuPairs.length}, scopes=${scopePairs.length}`,
        actor: this.actorOf(actor),
      },
      () =>
        this.prisma.$transaction(async (tx) => {
          const group = await tx.group_permissions.create({
            data: {
              name: dto.name,
              description: dto.description ?? null,
              status_id: dto.status_id,
              is_system: dto.is_system ?? false,
              is_full_access: dto.is_full_access ?? false,
              is_active: dto.is_active ?? true,
              created_by: actor.username,
              created_at: nowLocal(),
            },
            select: { id: true },
          });

          if (userIds.length) {
            await tx.group_permission_users.createMany({
              data: userIds.map((uid) => ({
                user_id: uid,
                group_permission_id: group.id,
                created_by: actor.username,
                created_at: nowLocal(),
              })),
            });
          }
          if (menuPairs.length) {
            await tx.group_permission_details.createMany({
              data: menuPairs.map((p) => ({
                group_permission_id: group.id,
                menu_id: p.menu_id,
                menu_action_id: p.menu_action_id,
                created_by: actor.username,
                created_at: nowLocal(),
              })),
            });
          }
          if (scopePairs.length) {
            await tx.group_permission_scopes.createMany({
              data: scopePairs.map((s) => ({
                group_permission_id: group.id,
                faculty_id: s.faculty_id,
                department_id: s.department_id,
                created_by: actor.username,
                created_at: nowLocal(),
              })),
            });
          }

          return group;
        }),
      (result) => result.id,
    );

    return ServiceResponse.created(
      await this.getFullModel(created.id),
      'Group permission created successfully',
    );
  }

  /**
   * 4) แก้ไข group permission — ถ้าส่ง users/menus/scopes มาด้วย จะ sync ให้ตรงกับที่ส่ง
   * (ที่ไม่ส่ง field ไหนมา = ไม่แตะ field นั้น) โดยแก้ข้อมูลกลุ่มหลัก + sync
   * สมาชิก/เมนู/ขอบเขต ทั้งหมดอยู่ใน DB transaction เดียว กัน rollback ครึ่งเดียว
   */
  async update(
    id: string,
    input: UpdateGroupPermissionDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<GroupPermissionModel>> {
    await this.assertNotSelfEscalation(actor, id, input.user_ids, input);
    const dto = await resolveStatusCodes(this.prisma, input);
    if (dto.status_id) {
      await this.ensureStatusExists(dto.status_id);
    }

    const { menus, user_ids, scopes, ...fields } = dto;
    const menuPairs = menus ? this.expandMenuPairs({ menus }) : undefined;

    const validations: Promise<void>[] = [];
    if (user_ids) validations.push(this.ensureUsersExist(user_ids));
    if (menuPairs) validations.push(this.ensureMenuPairsValid(menuPairs));
    if (scopes) validations.push(this.ensureScopePairsValid(scopes));
    await Promise.all(validations);

    const before = await this.prisma.group_permissions.findUnique({
      where: { id },
    });
    await this.auditLog.track(
      {
        ...AUDIT_EVENT.GROUP_PERMISSION_UPDATED,
        entityId: id,
        actor: this.actorOf(actor),
        changes: auditChanges(before, fields),
      },
      async () => {
        await this.ensureExists(id);

        await this.prisma.$transaction(async (tx) => {
          await tx.group_permissions.update({
            where: { id },
            data: {
              ...fields,
              updated_at: nowLocal(),
              updated_by: actor.username,
            },
            select: { id: true },
          });

          if (user_ids) {
            await this.syncUsersRows(tx, id, user_ids, actor);
          }
          if (menuPairs) {
            await this.syncMenuRows(tx, id, menuPairs, actor);
          }
          if (scopes) {
            await this.syncScopeRows(tx, id, scopes, actor);
          }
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
    await this.assertNotSelfEscalation(actor, id);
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
    await this.assertNotSelfEscalation(actor, id, dto.user_ids);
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
    await this.assertNotSelfEscalation(actor, id, dto.user_ids);
    await this.auditLog.track(
      {
        ...AUDIT_EVENT.GROUP_PERMISSION_USERS_UPDATED,
        entityId: id,
        actor: this.actorOf(actor),
      },
      async () => {
        await this.ensureExists(id);
        await this.ensureUsersExist(dto.user_ids);
        return this.prisma.$transaction((tx) =>
          this.syncUsersRows(tx, id, dto.user_ids, actor),
        );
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
    await this.assertNotSelfEscalation(actor, id);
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
    await this.assertNotSelfEscalation(actor, id);
    const pairs = this.expandMenuPairs(dto);

    await this.auditLog.track(
      {
        ...AUDIT_EVENT.GROUP_PERMISSION_MENUS_UPDATED,
        entityId: id,
        actor: this.actorOf(actor),
      },
      async () => {
        await this.ensureExists(id);
        await this.ensureMenuPairsValid(pairs);
        return this.prisma.$transaction((tx) =>
          this.syncMenuRows(tx, id, pairs, actor),
        );
      },
    );

    return ServiceResponse.ok(
      await this.getFullModel(id),
      'Menu permissions synced successfully',
    );
  }

  // ==========================================================================
  // Write — ขอบเขตข้อมูลของกลุ่ม (group_permission_scopes)
  // ==========================================================================

  /** 9) เพิ่มขอบเขตข้อมูลเข้ากลุ่ม — append เฉพาะคู่ (faculty, department) ที่ยังไม่มี */
  async addScopes(
    id: string,
    dto: GroupPermissionScopesDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<GroupPermissionModel>> {
    await this.assertNotSelfEscalation(actor, id);
    await this.auditLog.track(
      {
        ...AUDIT_EVENT.GROUP_PERMISSION_SCOPES_UPDATED,
        entityId: id,
        actor: this.actorOf(actor),
        description: `add scopes: ${dto.scopes.length} requested`,
      },
      async () => {
        await this.ensureExists(id);
        await this.ensureScopePairsValid(dto.scopes);

        const current = await this.currentScopeKeys(id);
        const toAdd = dto.scopes.filter((s) => !current.has(this.scopeKey(s)));

        if (toAdd.length) {
          await this.prisma.group_permission_scopes.createMany({
            data: toAdd.map((s) => ({
              group_permission_id: id,
              faculty_id: s.faculty_id,
              department_id: s.department_id,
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
      'Scopes added successfully',
    );
  }

  /**
   * 10) sync ขอบเขตข้อมูลในกลุ่ม — ส่งมาเท่าไหร่ = ขอบเขตในกลุ่มเท่านั้น
   * คู่ (faculty, department) ที่เคยมีแต่ไม่ส่งมา = เอาออก
   */
  async syncScopes(
    id: string,
    dto: GroupPermissionScopesDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<GroupPermissionModel>> {
    await this.assertNotSelfEscalation(actor, id);
    await this.auditLog.track(
      {
        ...AUDIT_EVENT.GROUP_PERMISSION_SCOPES_UPDATED,
        entityId: id,
        actor: this.actorOf(actor),
      },
      async () => {
        await this.ensureExists(id);
        await this.ensureScopePairsValid(dto.scopes);
        return this.prisma.$transaction((tx) =>
          this.syncScopeRows(tx, id, dto.scopes, actor),
        );
      },
    );

    return ServiceResponse.ok(
      await this.getFullModel(id),
      'Scopes synced successfully',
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
  // เมนูเปลี่ยนเฉพาะตอนรัน master-data.sql จึงเก็บไว้ในหน่วยความจำสั้น ๆ
  private loadMenus(): Promise<MenuTreeRow[]> {
    const now = Date.now();
    if (!this.menuCache || this.menuCache.expiresAt <= now) {
      const rows = this.prisma.menus.findMany({
        where: { is_active: true },
        select: menuTreeSelect,
      });
      this.menuCache = { rows, expiresAt: now + MENU_CACHE_TTL_MS };
      // query พัง = ไม่เก็บไว้ ให้ครั้งถัดไปลองใหม่
      rows.catch(() => {
        this.menuCache = null;
      });
    }
    return this.menuCache.rows;
  }
  private menuCache: {
    rows: Promise<MenuTreeRow[]>;
    expiresAt: number;
  } | null = null;

  // ดึง group + map เป็น model เต็ม (ใช้ทั้ง findOne และหลัง mutation)
  private async getFullModel(id: string): Promise<GroupPermissionModel> {
    const [[row], menus] = await Promise.all([
      this.prisma.$queryRaw<GroupPermissionRow[]>`
        SELECT * FROM get_group_permission_detail(${id}::uuid)`,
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

  private async ensureUserExists(
    userId: string,
  ): Promise<{ id: string; username: string }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, username: true },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return user;
  }

  // เช็คว่า status_id มีอยู่จริงก่อน insert/update กัน FK error ที่หน้าตาไม่ดี (500)
  private async ensureStatusExists(statusId: string): Promise<void> {
    const status = await this.prisma.statuses.findUnique({
      where: { id: statusId },
      select: { id: true },
    });
    if (!status) {
      throw new BadRequestException('Status not found');
    }
  }

  // ทุก user id ที่ส่งมาต้องมีอยู่จริงและยัง active ไม่งั้น 400 พร้อมบอกตัวที่หาย
  private async ensureUsersExist(userIds: string[]): Promise<void> {
    if (!userIds.length) return;
    const found = await this.prisma.user.findMany({
      where: { id: { in: userIds }, is_active: true },
      select: { id: true },
    });
    const foundIds = new Set(found.map((u) => u.id));
    const missing = userIds.filter((uid) => !foundIds.has(uid));
    if (missing.length) {
      throw new BadRequestException(
        `Unknown or inactive user id(s): ${missing.join(', ')}`,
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

  /**
   * sync สมาชิกในกลุ่มจริง ๆ (diff + delete/create) — รับ `tx` เพื่อให้เรียกได้ทั้ง
   * แบบ standalone (ครอบ transaction เอง) และแบบมัดรวมกับ mutation อื่นใน create/update
   */
  private async syncUsersRows(
    tx: Prisma.TransactionClient,
    id: string,
    userIds: string[],
    actor: AuthUser,
  ): Promise<{ added: number; removed: number; kept: number }> {
    const desired = new Set(userIds);
    const currentRows = await tx.group_permission_users.findMany({
      where: { group_permission_id: id, is_active: true },
      select: { id: true, user_id: true },
    });

    const currentIds = new Set(currentRows.map((r) => r.user_id));
    const removeRowIds = currentRows
      .filter((r) => !desired.has(r.user_id))
      .map((r) => r.id);
    const toAdd = userIds.filter((uid) => !currentIds.has(uid));

    if (removeRowIds.length) {
      await tx.group_permission_users.deleteMany({
        where: { id: { in: removeRowIds } },
      });
    }
    if (toAdd.length) {
      await tx.group_permission_users.createMany({
        data: toAdd.map((uid) => ({
          user_id: uid,
          group_permission_id: id,
          created_by: actor.username,
          created_at: nowLocal(),
        })),
      });
    }

    return {
      added: toAdd.length,
      removed: removeRowIds.length,
      kept: currentIds.size - removeRowIds.length,
    };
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
  private expandMenuPairs(dto: GroupPermissionMenusDto) {
    const seen = new Set<string>();
    const pairs: { menu_id: string; menu_action_id: string }[] = [];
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

  // ตรวจว่าทั้ง menu และ action มีจริงและยัง active (กัน FK พัง/แอบ grant ของที่ปิดใช้งานไปแล้ว)
  //
  // NOTE: menu_actions ไม่ได้ผูกกับเมนูอีกต่อไป (เป็น catalog กลาง view/create/edit/delete
  // ใช้ร่วมทุกเมนู) จึงเช็ค "action นี้เป็นของเมนูนี้จริงไหม" ไม่ได้แล้ว — ทุก action
  // ใช้ได้กับทุกเมนูโดยนิยาม
  private async ensureMenuPairsValid(
    pairs: { menu_id: string; menu_action_id: string }[],
  ): Promise<void> {
    if (!pairs.length) return;
    const menuIds = [...new Set(pairs.map((p) => p.menu_id))];
    const actionIds = [...new Set(pairs.map((p) => p.menu_action_id))];

    const [menus, actions] = await Promise.all([
      this.prisma.menus.findMany({
        where: { id: { in: menuIds }, is_active: true },
        select: { id: true },
      }),
      this.prisma.menu_actions.findMany({
        where: { id: { in: actionIds }, is_active: true },
        select: { id: true },
      }),
    ]);
    const validMenus = new Set(menus.map((m) => m.id));
    const validActions = new Set(actions.map((a) => a.id));

    for (const p of pairs) {
      if (!validMenus.has(p.menu_id)) {
        throw new BadRequestException(
          `Unknown or inactive menu id: ${p.menu_id}`,
        );
      }
      if (!validActions.has(p.menu_action_id)) {
        throw new BadRequestException(
          `Unknown or inactive menu action id: ${p.menu_action_id}`,
        );
      }
    }
  }

  // key ของคู่สิทธิ์ ไว้เทียบ add/remove
  private pairKey(p: { menu_id: string; menu_action_id: string }): string {
    return `${p.menu_id}:${p.menu_action_id}`;
  }

  /**
   * sync เมนู/สิทธิ์ในกลุ่มจริง ๆ (diff + delete/create) — รับ `tx` ด้วยเหตุผลเดียวกับ
   * syncUsersRows (ใช้ซ้ำได้ทั้ง standalone endpoint และ bundled create/update)
   */
  private async syncMenuRows(
    tx: Prisma.TransactionClient,
    id: string,
    pairs: { menu_id: string; menu_action_id: string }[],
    actor: AuthUser,
  ): Promise<{ added: number; removed: number; kept: number }> {
    const desiredKeys = new Set(pairs.map((p) => this.pairKey(p)));
    const currentRows = await tx.group_permission_details.findMany({
      where: { group_permission_id: id, is_active: true },
      select: { id: true, menu_id: true, menu_action_id: true },
    });

    const currentKeys = new Set(currentRows.map((r) => this.pairKey(r)));
    const removeRowIds = currentRows
      .filter((r) => !desiredKeys.has(this.pairKey(r)))
      .map((r) => r.id);
    const toAdd = pairs.filter((p) => !currentKeys.has(this.pairKey(p)));

    if (removeRowIds.length) {
      await tx.group_permission_details.deleteMany({
        where: { id: { in: removeRowIds } },
      });
    }
    if (toAdd.length) {
      await tx.group_permission_details.createMany({
        data: toAdd.map((p) => ({
          group_permission_id: id,
          menu_id: p.menu_id,
          menu_action_id: p.menu_action_id,
          created_by: actor.username,
          created_at: nowLocal(),
        })),
      });
    }

    return {
      added: toAdd.length,
      removed: removeRowIds.length,
      kept: currentKeys.size - removeRowIds.length,
    };
  }

  // ขอบเขตปัจจุบัน (faculty:department) ที่ active
  private async currentScopeKeys(id: string): Promise<Set<string>> {
    const rows = await this.prisma.group_permission_scopes.findMany({
      where: { group_permission_id: id, is_active: true },
      select: { faculty_id: true, department_id: true },
    });
    return new Set(rows.map((r) => this.scopeKey(r)));
  }

  // ตรวจว่า faculty/department มีจริง+active และ department สังกัด faculty ที่ระบุจริง
  private async ensureScopePairsValid(
    pairs: { faculty_id: string; department_id: string }[],
  ): Promise<void> {
    if (!pairs.length) return;
    const departmentIds = [...new Set(pairs.map((p) => p.department_id))];
    const departments = await this.prisma.departments.findMany({
      where: {
        id: { in: departmentIds },
        is_active: true,
        faculties: { is_active: true },
      },
      select: { id: true, faculty_id: true },
    });
    const departmentFaculty = new Map(
      departments.map((d) => [d.id, d.faculty_id]),
    );

    for (const p of pairs) {
      const facultyId = departmentFaculty.get(p.department_id);
      if (!facultyId) {
        throw new BadRequestException(
          `Unknown or inactive department id: ${p.department_id}`,
        );
      }
      if (facultyId !== p.faculty_id) {
        throw new BadRequestException(
          `Department ${p.department_id} does not belong to faculty ${p.faculty_id}`,
        );
      }
    }
  }

  // key ของคู่ขอบเขต ไว้เทียบ add/remove
  private scopeKey(s: { faculty_id: string; department_id: string }): string {
    return `${s.faculty_id}:${s.department_id}`;
  }

  /**
   * sync ขอบเขตข้อมูลในกลุ่มจริง ๆ (diff + delete/create) — รับ `tx` ด้วยเหตุผลเดียวกับ
   * syncUsersRows/syncMenuRows
   */
  private async syncScopeRows(
    tx: Prisma.TransactionClient,
    id: string,
    pairs: { faculty_id: string; department_id: string }[],
    actor: AuthUser,
  ): Promise<{ added: number; removed: number; kept: number }> {
    const desiredKeys = new Set(pairs.map((s) => this.scopeKey(s)));
    const currentRows = await tx.group_permission_scopes.findMany({
      where: { group_permission_id: id, is_active: true },
      select: { id: true, faculty_id: true, department_id: true },
    });

    const currentKeys = new Set(currentRows.map((r) => this.scopeKey(r)));
    const removeRowIds = currentRows
      .filter((r) => !desiredKeys.has(this.scopeKey(r)))
      .map((r) => r.id);
    const toAdd = pairs.filter((s) => !currentKeys.has(this.scopeKey(s)));

    if (removeRowIds.length) {
      await tx.group_permission_scopes.deleteMany({
        where: { id: { in: removeRowIds } },
      });
    }
    if (toAdd.length) {
      await tx.group_permission_scopes.createMany({
        data: toAdd.map((s) => ({
          group_permission_id: id,
          faculty_id: s.faculty_id,
          department_id: s.department_id,
          created_by: actor.username,
          created_at: nowLocal(),
        })),
      });
    }

    return {
      added: toAdd.length,
      removed: removeRowIds.length,
      kept: currentKeys.size - removeRowIds.length,
    };
  }

  /**
   * กันการยกระดับสิทธิ์ตัวเอง (ยกเว้น SYSTEM_MANAGER):
   * ห้ามแก้/ลบกลุ่มที่ตัวเองเป็นสมาชิก และห้ามเพิ่มตัวเองเข้ากลุ่มใด
   */
  private async assertNotSelfEscalation(
    actor: AuthUser,
    groupId: string | null,
    userIds?: string[],
    flags?: { is_full_access?: boolean; is_system?: boolean },
  ): Promise<void> {
    if ((await this.access.scopeOf(actor)).isSystemManager) return;
    if (flags?.is_full_access !== undefined || flags?.is_system) {
      throw new ForbiddenException(
        'Only a system manager can set full access or system groups',
      );
    }
    if (groupId && (await this.ensureExists(groupId)).is_system) {
      throw new ForbiddenException(
        'Only a system manager can change a system group',
      );
    }
    if (userIds?.includes(actor.userId)) {
      throw new ForbiddenException(
        'You cannot add yourself to a permission group',
      );
    }
    if (groupId) {
      const member = await this.prisma.group_permission_users.count({
        where: {
          group_permission_id: groupId,
          user_id: actor.userId,
          is_active: true,
        },
      });
      if (member) {
        throw new ForbiddenException(
          'You cannot change a permission group you belong to',
        );
      }
    }
  }

  /**
   * เติม is_full_access และ can_manage ให้แต่ละกลุ่ม (ฝั่งหน้าจอใช้ซ่อนปุ่มรายแถว)
   * can_manage = SYSTEM_MANAGER หรือ (ไม่ใช่กลุ่มระบบ และผู้เรียกไม่ได้อยู่ในกลุ่ม)
   */
  private async withAccess<
    T extends {
      id: string;
      is_system: boolean;
      is_full_access: boolean;
      can_manage?: boolean;
    },
  >(items: T[], actor: AuthUser): Promise<T[]> {
    if (!items.length) return items;
    const ids = items.map((g) => g.id);
    const [scope, groups, memberships] = await Promise.all([
      this.access.scopeOf(actor),
      this.prisma.group_permissions.findMany({
        where: { id: { in: ids } },
        select: { id: true, is_full_access: true },
      }),
      this.prisma.group_permission_users.findMany({
        where: {
          group_permission_id: { in: ids },
          user_id: actor.userId,
          is_active: true,
        },
        select: { group_permission_id: true },
      }),
    ]);
    const fullAccess = new Map(groups.map((g) => [g.id, g.is_full_access]));
    const mine = new Set(memberships.map((m) => m.group_permission_id));
    return items.map((g) => ({
      ...g,
      is_full_access: fullAccess.get(g.id) ?? false,
      can_manage: scope.isSystemManager || (!g.is_system && !mine.has(g.id)),
    }));
  }
}

const ACTION_ORDER: string[] = Object.values(MENU_ACTION);
/** ลำดับคอลัมน์ action — action ที่ไม่รู้จักต่อท้าย */
function actionRank(code: string): number {
  const i = ACTION_ORDER.indexOf(code.toUpperCase());
  return i === -1 ? ACTION_ORDER.length : i;
}
