import { type DepartmentScope } from '../../authentication/access/access-scope.service';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';
import { nowLocal } from '../../../common/time.util';
import { AUDIT_ACTOR_TYPE, AUDIT_EVENT } from '../../../constants';
import { PrismaService } from '../../../database/prisma.service';
import { ServiceResponse } from '../../../response';
import { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import { AuditLogService } from '../../activity-logs/audit-log/audit-log.service';
import { CourseScopeDto } from './dto/course-scope.dto';
import { ListGroupMembersDto } from './dto/list-group-members.dto';
import { ListCourseGroupsDto } from './dto/list-course-groups.dto';
import {
  CreateGroupDto,
  GroupMemberInputDto,
  UpdateGroupDto,
} from './dto/save-group.dto';
import {
  GroupMemberRefModel,
  GroupModel,
  GroupWithMembersModel,
  PagedGroupMemberModel,
  PagedCourseGroupsModel,
  PagedGroupModel,
} from './entity/group.model';
import {
  ProfileUrlMap,
  toGroupMemberModelFromFn,
  toGroupModel,
  toGroupWithMembersModelFromFn,
} from './mapper/group.mapper';
import {
  GroupFnRow,
  GroupMemberFnRow,
  groupSelect,
} from './select/group.select';
import { auditChanges } from '../../activity-logs/audit-log/utils/audit-diff.util';

// กลุ่มไม่ผูกรายวิชาโดยตรง — ผูกผ่าน group_members.course_id
// การเพิ่ม/แก้ไข/ลบ จึงทำในบริบทของรายวิชาหนึ่งเสมอ
@Injectable()
export class GroupService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  /** รายการกลุ่มที่ active เท่านั้น เรียงล่าสุดขึ้นก่อน + แบ่งหน้า/ค้นหา */
  async findAll(
    query: PaginationQueryDto,
    scope: DepartmentScope = null,
  ): Promise<ServiceResponse<PagedGroupModel>> {
    const where: Prisma.groupsWhereInput = {
      is_active: true,
      ...(scope
        ? {
            group_members: {
              some: {
                is_active: true,
                courses: { department_id: { in: scope } },
              },
            },
          }
        : {}),
    };
    if (query.keyword) {
      where.name = { contains: query.keyword, mode: 'insensitive' };
    }

    const [rows, total_count] = await Promise.all([
      this.prisma.groups.findMany({
        where,
        select: groupSelect,
        orderBy: { created_at: 'desc' },
        skip: query.page * query.page_size,
        take: query.page_size,
      }),
      this.prisma.groups.count({ where }),
    ]);

    return ServiceResponse.ok(
      { items: rows.map(toGroupModel), total_count },
      'Groups retrieved successfully',
    );
  }

  async findOne(id: string): Promise<ServiceResponse<GroupModel>> {
    const row = await this.prisma.groups.findUnique({
      where: { id },
      select: groupSelect,
    });
    if (!row) {
      throw new NotFoundException('Group not found');
    }

    return ServiceResponse.ok(
      toGroupModel(row),
      'Group retrieved successfully',
    );
  }

  /**
   * สมาชิกของกลุ่มในรายวิชาหนึ่ง — ต้องระบุ course_id เสมอ (ดู ListGroupMembersDto)
   * ใช้ get_group_member_list() ใน DB
   */
  async findMembers(
    id: string,
    query: ListGroupMembersDto,
  ): Promise<ServiceResponse<PagedGroupMemberModel>> {
    await this.ensureExists(id);

    const filters = Prisma.sql`
      ${id}::uuid,
      ${query.course_id}::uuid,
      search_keyword => ${query.keyword ?? null}::text`;
    const rows = await this.prisma.$queryRaw<GroupMemberFnRow[]>`
      SELECT * FROM get_group_member_list(
        ${filters},
        page_index => ${query.page}::int,
        page_size  => ${query.page_size}::int
      )`;
    let total_count = Number(rows[0]?.total_count ?? 0);
    if (!rows.length && query.page > 0) {
      // เลยหน้าสุดท้าย: ยังต้องตอบจำนวนจริงกลับไป
      const [first] = await this.prisma.$queryRaw<{ total_count: bigint }[]>`
        SELECT total_count FROM get_group_member_list(${filters}, page_size => 1)`;
      total_count = Number(first?.total_count ?? 0);
    }
    const profileUrls = await this.profileUrlsOf(rows.map((r) => r.user_id));

    return ServiceResponse.ok(
      {
        items: rows.map((row) => toGroupMemberModelFromFn(row, profileUrls)),
        total_count,
      },
      'Group members retrieved successfully',
    );
  }

  /**
   * กลุ่มที่มีสมาชิก active ในรายวิชานี้ พร้อมสมาชิก (ไม่แบ่งหน้า) เรียงตามวันที่สร้าง
   * ใช้ get_group_list_by_course() ใน DB (ไม่นับสมาชิกที่บัญชีถูกลบแล้ว)
   */
  async findByCourse(
    courseId: string,
  ): Promise<ServiceResponse<GroupWithMembersModel[]>> {
    const course = await this.getCourseRef(courseId);
    const rows = await this.prisma.$queryRaw<GroupFnRow[]>`
      SELECT * FROM get_group_list_by_course(${courseId}::uuid)`;
    const profileUrls = await this.profileUrlsOfGroups(rows);

    return ServiceResponse.ok(
      rows.map((row) =>
        toGroupWithMembersModelFromFn(row, course, profileUrls),
      ),
      'Groups retrieved successfully',
    );
  }

  /**
   * หน้ากลุ่ม/ทีม: คู่ (กลุ่ม, รายวิชา) ทีละหน้า + ตัวเลขสรุปของขอบเขตเดียวกัน (ไม่ขึ้นกับคำค้น)
   * ไม่ระบุรายวิชา = ทุกรายวิชาที่ประเมินเป็นกลุ่มได้
   */
  async findCourseGroups(
    query: ListCourseGroupsDto,
    departments: DepartmentScope = null,
  ): Promise<ServiceResponse<PagedCourseGroupsModel>> {
    const baseCourseFilter = query.course_id
      ? Prisma.sql`c.id = ${query.course_id}::uuid`
      : Prisma.sql`c.assessment_type IN ('group', 'both', 'เป็นกลุ่ม', 'ได้ทั้งสองแบบ')`;
    // ขอบเขตกลุ่มสิทธิ์ — เฉพาะรายวิชาในภาควิชาที่ดูแล (ว่าง = ไม่เห็นอะไร)
    const courseFilter = !departments
      ? baseCourseFilter
      : departments.length
        ? Prisma.sql`${baseCourseFilter} AND c.department_id IN (${Prisma.join(departments.map((id) => Prisma.sql`${id}::uuid`))})`
        : Prisma.sql`FALSE`;
    const keyword = query.keyword?.trim();
    const nameFilter = keyword
      ? Prisma.sql`AND g.name ILIKE ${'%' + keyword.replace(/[\\%_]/g, (m) => `\\${m}`) + '%'}`
      : Prisma.empty;
    const scope = Prisma.sql`
      FROM group_members gm
      JOIN groups g  ON g.id = gm.group_id AND g.is_active
      JOIN courses c ON c.id = gm.course_id AND c.is_active
      JOIN users u   ON u.id = gm.user_id AND u.is_active
      WHERE gm.is_active AND ${courseFilter}`;

    const [pairs, [counts], [summary]] = await Promise.all([
      this.prisma.$queryRaw<{ group_id: string; course_id: string }[]>`
        SELECT gm.group_id, gm.course_id ${scope} ${nameFilter}
        GROUP BY gm.group_id, gm.course_id, c.course_code, g.created_at
        ORDER BY c.course_code ASC, g.created_at ASC
        OFFSET ${query.page * query.page_size} LIMIT ${query.page_size}`,
      this.prisma.$queryRaw<{ total: bigint }[]>`
        SELECT count(DISTINCT (gm.group_id, gm.course_id)) AS total ${scope} ${nameFilter}`,
      this.prisma.$queryRaw<
        { total_groups: bigint; members: bigint; avg_size: number | null }[]
      >`
        SELECT count(*) AS total_groups,
               (SELECT count(DISTINCT gm.user_id) ${scope}) AS members,
               avg(size)::float AS avg_size
        FROM (SELECT count(*) AS size ${scope} GROUP BY gm.group_id, gm.course_id) sizes`,
    ]);

    // รายละเอียดของคู่ในหน้านี้ — get_group_member_detail() ใน DB ทีละคู่ (คงลำดับเดียวกับ SQL)
    const courseIds = [...new Set(pairs.map((pair) => pair.course_id))];
    const [courses, details] = await Promise.all([
      Promise.all(courseIds.map((courseId) => this.getCourseRef(courseId))),
      Promise.all(
        pairs.map(async (pair) => {
          const [row] = await this.prisma.$queryRaw<GroupFnRow[]>`
            SELECT * FROM get_group_member_detail(
              ${pair.group_id}::uuid, ${pair.course_id}::uuid)`;
          return row ? { row, courseId: pair.course_id } : null;
        }),
      ),
    ]);
    const courseOf = new Map(courses.map((course) => [course.id, course]));
    const found = details.filter((detail) => detail !== null);
    const profileUrls = await this.profileUrlsOfGroups(
      found.map((detail) => detail.row),
    );
    const items = found.map(({ row, courseId }) =>
      toGroupWithMembersModelFromFn(row, courseOf.get(courseId)!, profileUrls),
    );

    return ServiceResponse.ok(
      {
        items,
        total_count: Number(counts?.total ?? 0),
        summary: {
          total_groups: Number(summary?.total_groups ?? 0),
          members_grouped: Number(summary?.members ?? 0),
          avg_size: Math.round((summary?.avg_size ?? 0) * 10) / 10,
        },
      },
      'Groups retrieved successfully',
    );
  }

  async create(
    input: CreateGroupDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<GroupWithMembersModel>> {
    const name = input.name.trim();
    const course = await this.getCourseRef(input.course_id);
    await this.ensureNameUnique(input.course_id, name);
    const members = await this.resolveMembers(input.members);

    const created = await this.auditLog.track(
      {
        ...AUDIT_EVENT.GROUP_CREATED,
        description: `course=${course.code} name=${name} members=${members.length}`,
        actor: this.actorOf(actor),
      },
      () =>
        this.prisma.$transaction(async (tx) => {
          const group = await tx.groups.create({
            data: {
              name,
              description: input.description?.trim() || null,
              created_by: actor.username,
              created_at: nowLocal(),
            },
            select: { id: true },
          });
          await tx.group_members.createMany({
            data: this.memberRows(group.id, input.course_id, members, actor),
          });
          return group;
        }),
      (result) => result.id,
    );

    return ServiceResponse.created(
      await this.getWithMembers(created.id, course),
      'Group created successfully',
    );
  }

  async update(
    id: string,
    input: UpdateGroupDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<GroupWithMembersModel>> {
    await this.ensureExists(id);
    const course = await this.getCourseRef(input.course_id);
    const name = input.name?.trim();
    if (name) {
      await this.ensureNameUnique(input.course_id, name, id);
    }
    const members = input.members
      ? await this.resolveMembers(input.members)
      : undefined;

    const before = await this.prisma.groups.findUnique({ where: { id } });
    const beforeMembers = members
      ? await this.prisma.group_members.count({
          where: { group_id: id, course_id: input.course_id, is_active: true },
        })
      : 0;
    await this.auditLog.track(
      {
        ...AUDIT_EVENT.GROUP_UPDATED,
        entityId: id,
        actor: this.actorOf(actor),
        changes: [
          { field: 'course_id', newValue: input.course_id },
          ...auditChanges(before, {
            name,
            description:
              input.description === undefined
                ? undefined
                : input.description.trim() || null,
          }),
          ...(members
            ? [
                {
                  field: 'members',
                  oldValue: String(beforeMembers),
                  newValue: String(members.length),
                },
              ]
            : []),
        ],
      },
      () =>
        this.prisma.$transaction(async (tx) => {
          const now = nowLocal();
          await tx.groups.update({
            where: { id },
            data: {
              ...(name !== undefined ? { name } : {}),
              ...(input.description !== undefined
                ? { description: input.description.trim() || null }
                : {}),
              updated_at: now,
              updated_by: actor.username,
            },
            select: { id: true },
          });
          if (!members) return;
          // แทนที่สมาชิกทั้งชุดของรายวิชานี้ — ปิดแถวเดิมแล้วสร้างใหม่ (สมาชิกวิชาอื่นไม่ถูกแตะ)
          await tx.group_members.updateMany({
            where: {
              group_id: id,
              course_id: input.course_id,
              is_active: true,
            },
            data: {
              is_active: false,
              updated_at: now,
              updated_by: actor.username,
            },
          });
          await tx.group_members.createMany({
            data: this.memberRows(id, input.course_id, members, actor),
          });
        }),
    );

    return ServiceResponse.ok(
      await this.getWithMembers(id, course),
      'Group updated successfully',
    );
  }

  /** ลบกลุ่มออกจากรายวิชานี้ (soft delete สมาชิก) — ไม่เหลือสมาชิกวิชาใดแล้วจึงปิดกลุ่มด้วย */
  async remove(
    id: string,
    query: CourseScopeDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<null>> {
    await this.auditLog.track(
      {
        ...AUDIT_EVENT.GROUP_DELETED,
        entityId: id,
        description: `course_id=${query.course_id}`,
        actor: this.actorOf(actor),
      },
      async () => {
        await this.ensureExists(id);
        return this.prisma.$transaction(async (tx) => {
          const now = nowLocal();
          const audit = { updated_at: now, updated_by: actor.username };
          await tx.group_members.updateMany({
            where: {
              group_id: id,
              course_id: query.course_id,
              is_active: true,
            },
            data: { is_active: false, ...audit },
          });
          const remaining = await tx.group_members.count({
            where: { group_id: id, is_active: true },
          });
          if (remaining === 0) {
            await tx.groups.update({
              where: { id },
              data: { is_active: false, ...audit },
              select: { id: true },
            });
          }
        });
      },
    );

    return ServiceResponse.empty('Group deleted successfully');
  }

  // ==========================================================================
  // helpers
  // ==========================================================================

  private actorOf(actor: AuthUser) {
    return {
      id: actor.userId,
      name: actor.username,
      type: AUDIT_ACTOR_TYPE.USER,
    };
  }

  /** กลุ่มพร้อมสมาชิกในรายวิชาหนึ่ง — ใช้ get_group_member_detail() ใน DB */
  private async getWithMembers(
    id: string,
    course: GroupMemberRefModel,
  ): Promise<GroupWithMembersModel> {
    const [row] = await this.prisma.$queryRaw<GroupFnRow[]>`
      SELECT * FROM get_group_member_detail(${id}::uuid, ${course.id}::uuid)`;
    if (!row) {
      throw new NotFoundException('Group not found');
    }
    return toGroupWithMembersModelFromFn(
      row,
      course,
      await this.profileUrlsOfGroups([row]),
    );
  }

  /** profile_url ของสมาชิกทุกคนในกลุ่มเหล่านี้ (function ใน DB ไม่ได้ส่งมา) */
  private profileUrlsOfGroups(rows: GroupFnRow[]): Promise<ProfileUrlMap> {
    return this.profileUrlsOf(
      rows.flatMap((row) => row.members.map((member) => member.users.id)),
    );
  }

  private async profileUrlsOf(userIds: string[]): Promise<ProfileUrlMap> {
    if (!userIds.length) return new Map();
    const users = await this.prisma.user.findMany({
      where: { id: { in: [...new Set(userIds)] } },
      select: { id: true, profile_url: true },
    });
    return new Map(users.map((user) => [user.id, user.profile_url]));
  }

  private async getCourseRef(courseId: string): Promise<GroupMemberRefModel> {
    const row = await this.prisma.courses.findFirst({
      where: { id: courseId, is_active: true },
      select: { id: true, course_code: true, name: true },
    });
    if (!row) {
      throw new NotFoundException('Course not found');
    }
    return { id: row.id, code: row.course_code, name: row.name };
  }

  /** ชื่อกลุ่มห้ามซ้ำกับกลุ่มอื่นในรายวิชาเดียวกัน (ยกเว้นตัวเอง ตอนแก้ไข) */
  private async ensureNameUnique(
    courseId: string,
    name: string,
    excludeId?: string,
  ): Promise<void> {
    const existing = await this.prisma.groups.findFirst({
      where: {
        name: { equals: name, mode: 'insensitive' },
        is_active: true,
        group_members: { some: { course_id: courseId, is_active: true } },
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException('Group name already exists in this course');
    }
  }

  /** ตรวจสมาชิก (ห้ามซ้ำ, บัญชีต้อง active) แล้วแปลง role_code → user_types.id */
  private async resolveMembers(
    members: GroupMemberInputDto[],
  ): Promise<(GroupMemberInputDto & { role_id: string })[]> {
    const userIds = members.map((member) => member.user_id);
    if (new Set(userIds).size !== userIds.length) {
      throw new BadRequestException('Duplicate member in group');
    }
    const users = await this.prisma.user.count({
      where: { id: { in: userIds }, is_active: true },
    });
    if (users !== userIds.length) {
      throw new NotFoundException('User not found');
    }
    const roleCodes = [...new Set(members.map((member) => member.role_code))];
    const roles = await this.prisma.user_types.findMany({
      where: { code: { in: roleCodes }, is_active: true },
      select: { id: true, code: true },
    });
    return members.map((member) => {
      const role = roles.find((item) => item.code === member.role_code);
      if (!role) {
        throw new BadRequestException(
          `Unknown or inactive role code: ${member.role_code}`,
        );
      }
      return { ...member, role_id: role.id };
    });
  }

  private memberRows(
    groupId: string,
    courseId: string,
    members: (GroupMemberInputDto & { role_id: string })[],
    actor: AuthUser,
  ): Prisma.group_membersCreateManyInput[] {
    const now = nowLocal();
    return members.map((member) => ({
      group_id: groupId,
      course_id: courseId,
      user_id: member.user_id,
      role_id: member.role_id,
      position: member.position?.trim() || null,
      created_by: actor.username,
      created_at: now,
    }));
  }

  private async ensureExists(id: string): Promise<void> {
    const row = await this.prisma.groups.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!row) {
      throw new NotFoundException('Group not found');
    }
  }
}
