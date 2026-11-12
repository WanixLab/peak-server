import {
  ForbiddenException,
  Global,
  Injectable,
  Module,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import type { AuthUser } from '../auth/decorators/current-user.decorator';

/** ชนิดผู้ใช้ที่เห็นข้อมูลทุกภาควิชา */
export const ADMIN_USER_TYPES = new Set([
  'ADMIN',
  'SUPER_ADMIN',
  'SYSTEM_MANAGER',
]);

/** ชนิดผู้ใช้ที่ทำได้ทุกอย่าง ไม่ขึ้นกับกลุ่มสิทธิ์ (ทั้งเมนูและขอบเขตข้อมูล) */
export const SYSTEM_MANAGER_USER_TYPE = 'SYSTEM_MANAGER';

/** ภาควิชาที่เห็นได้ — null = ทุกภาควิชา */
export type DepartmentScope = string[] | null;

/** where ของแถวที่มี department_id ตามขอบเขต */
export function departmentWhere(scope: DepartmentScope): {
  department_id?: { in: string[] };
} {
  return scope ? { department_id: { in: scope } } : {};
}

export interface AccessScope {
  userId: string;
  username: string;
  /** เห็น/จัดการได้ทุกภาควิชา */
  isAdmin: boolean;
  /** ชนิดผู้ใช้ SYSTEM_MANAGER — ข้ามกลุ่มสิทธิ์ทั้งหมด */
  isSystemManager: boolean;
  /** อยู่ในกลุ่มสิทธิ์ที่เปิด is_full_access */
  isFullAccess: boolean;
  /** ภาควิชาจาก group_permission_scopes ของกลุ่มสิทธิ์ที่ผู้ใช้อยู่ */
  departmentIds: string[];
}

/**
 * ขอบเขตข้อมูล (data scope) ของผู้ใช้ — ใช้ร่วมกับสิทธิ์เมนู (MenuPermissionGuard)
 *   สิทธิ์เมนู = เข้าหน้า/ทำ action ได้หรือไม่
 *   ขอบเขตข้อมูล = เห็น/จัดการ "งานไหน" ได้บ้าง
 *
 * งานประเมินที่อยู่ในขอบเขต:
 *   - ผู้ดูแลระบบ: ทุกงาน
 *   - คนอื่น: งานที่ตัวเองสร้าง + งานของรายวิชาในภาควิชาที่กลุ่มสิทธิ์กำหนด
 */
@Injectable()
export class AccessScopeService {
  constructor(private readonly prisma: PrismaService) {}

  async scopeOf(actor: AuthUser): Promise<AccessScope> {
    const user = await this.prisma.user.findFirst({
      where: { id: actor.userId, is_active: true },
      select: {
        username: true,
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
                  select: { department_id: true },
                },
              },
            },
          },
        },
      },
    });
    if (!user) throw new ForbiddenException('Active user not found');
    const userType = user.user_types.code.toUpperCase();
    const isFullAccess = user.group_permission_users.some(
      (m) => m.group_permissions.is_full_access,
    );
    return {
      isSystemManager: userType === SYSTEM_MANAGER_USER_TYPE,
      isFullAccess,
      userId: actor.userId,
      username: user.username,
      // ผู้ดูแลระบบ = ชนิดผู้ใช้ผู้ดูแล หรืออยู่ในกลุ่มสิทธิ์ที่เปิด is_full_access (เช่น Super Administrator)
      isAdmin:
        ADMIN_USER_TYPES.has(user.user_types.code.toUpperCase()) ||
        user.group_permission_users.some(
          (m) => m.group_permissions.is_full_access,
        ),
      departmentIds: [
        ...new Set(
          user.group_permission_users.flatMap((m) =>
            m.group_permissions.group_permission_scopes.map(
              (s) => s.department_id,
            ),
          ),
        ),
      ],
    };
  }

  /**
   * ขอบเขตข้อมูลวิชาการ (นักศึกษา รายวิชา กลุ่ม หน่วยงาน) ตาม group_permission_scopes
   * SYSTEM_MANAGER หรือกลุ่ม is_full_access = ทุกภาควิชา (null)
   */
  async academicScope(actor: AuthUser): Promise<DepartmentScope> {
    const scope = await this.scopeOf(actor);
    return scope.isSystemManager || scope.isFullAccess
      ? null
      : scope.departmentIds;
  }

  /** ภาควิชาต้องอยู่ในขอบเขต — ใช้ก่อนสร้าง/แก้/ลบข้อมูลวิชาการ */
  assertDepartmentInScope(
    scope: DepartmentScope,
    departmentId: string | null | undefined,
  ): void {
    if (!scope) return;
    if (!departmentId || !scope.includes(departmentId)) {
      throw new ForbiddenException(
        'Department is outside your permission scope',
      );
    }
  }

  /** ต้องเห็นทุกภาควิชา — ใช้กับงานโครงสร้างหน่วยงาน (สร้าง/แก้/ลบคณะ, สร้างสาขา) */
  async assertFullAcademicScope(actor: AuthUser): Promise<void> {
    if (await this.academicScope(actor)) {
      throw new ForbiddenException(
        'This action requires access to every department',
      );
    }
  }

  /** รายวิชาต้องอยู่ในขอบเขตข้อมูลวิชาการ (นอกขอบเขต = 404) */
  async assertCourseInAcademicScope(
    courseId: string,
    actor: AuthUser,
  ): Promise<DepartmentScope> {
    const scope = await this.academicScope(actor);
    if (!scope) return scope;
    const course = await this.prisma.courses.findFirst({
      where: { id: courseId, department_id: { in: scope } },
      select: { id: true },
    });
    if (!course) throw new NotFoundException('Course not found');
    return scope;
  }

  /** where ของงานประเมินที่อยู่ในขอบเขต (ไม่รวมเงื่อนไข is_active) */
  assignmentWhere(scope: AccessScope): Prisma.evaluation_assignmentsWhereInput {
    if (scope.isAdmin) return {};
    return {
      OR: [
        { created_by: scope.username },
        ...(scope.departmentIds.length
          ? [{ courses: { department_id: { in: scope.departmentIds } } }]
          : []),
      ],
    };
  }

  /** id ของงานในขอบเขต จากรายการที่ให้มา (null = ทุกงาน, ใช้กับผู้ดูแลระบบ) */
  async assignmentIdsInScope(
    scope: AccessScope,
    ids?: string[],
  ): Promise<Set<string> | null> {
    if (scope.isAdmin) return null;
    const rows = await this.prisma.evaluation_assignments.findMany({
      where: {
        is_active: true,
        ...(ids ? { id: { in: ids } } : {}),
        ...this.assignmentWhere(scope),
      },
      select: { id: true },
    });
    return new Set(rows.map((r) => r.id));
  }

  /** งานต้องอยู่ในขอบเขต — นอกขอบเขตตอบ 404 เหมือนไม่มีงานนี้ (ไม่บอกว่ามีอยู่) */
  async assertAssignment(id: string, actor: AuthUser): Promise<void> {
    const scope = await this.scopeOf(actor);
    if (scope.isAdmin) return;
    const found = await this.prisma.evaluation_assignments.count({
      where: { id, is_active: true, ...this.assignmentWhere(scope) },
    });
    if (!found) throw new NotFoundException('Evaluation assignment not found');
  }

  /** ชุดการประเมินในขอบเขต: สร้างเอง หรือรายวิชาอยู่ในภาควิชาที่ดูแล */
  async assertSeries(id: string, actor: AuthUser): Promise<void> {
    const scope = await this.scopeOf(actor);
    if (scope.isAdmin) return;
    const found = await this.prisma.evaluation_series.count({
      where: {
        id,
        is_active: true,
        OR: [
          { created_by: scope.username },
          ...(scope.departmentIds.length
            ? [{ courses: { department_id: { in: scope.departmentIds } } }]
            : []),
        ],
      },
    });
    if (!found) throw new NotFoundException('Evaluation series not found');
  }

  /** สร้าง/ย้ายงานไปรายวิชานี้ได้หรือไม่ — รายวิชาต้องอยู่ในภาควิชาของขอบเขต */
  async assertCourse(courseId: string, actor: AuthUser): Promise<void> {
    const scope = await this.scopeOf(actor);
    if (scope.isAdmin) return;
    const course = await this.prisma.courses.findFirst({
      where: { id: courseId, is_active: true },
      select: { department_id: true },
    });
    if (!course || !scope.departmentIds.includes(course.department_id)) {
      throw new ForbiddenException('Course is outside your permission scope');
    }
  }
}

@Global()
@Module({
  providers: [AccessScopeService],
  exports: [AccessScopeService],
})
export class AccessScopeModule {}
