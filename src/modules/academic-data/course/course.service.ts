import {
  departmentWhere,
  type DepartmentScope,
} from '../../authentication/access/access-scope.service';
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { resolveStatusCodes } from '../../../common/resolve-status-codes';
import { nowLocal } from '../../../common/time.util';
import { AUDIT_ACTOR_TYPE, AUDIT_EVENT } from '../../../constants';
import { PrismaService } from '../../../database/prisma.service';
import { ServiceResponse } from '../../../response';
import { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import { AuditLogService } from '../../activity-logs/audit-log/audit-log.service';
import { CreateCourseDto } from './dto/create-course.dto';
import { ListCoursesDto } from './dto/list-courses.dto';
import { UpdateCourseDto } from './dto/update-course.dto';
import { CourseModel, PagedCourseModel } from './entity/course.model';
import { toCourseModel } from './mapper/course.mapper';
import { courseSelect } from './select/course.select';
import { auditChanges } from '../../activity-logs/audit-log/utils/audit-diff.util';

@Injectable()
export class CourseService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  /** รายการรายวิชาที่ active เท่านั้น เรียงล่าสุดขึ้นก่อน + แบ่งหน้า/ค้นหา/กรองตามภาควิชา */
  /** ภาควิชาของรายวิชา — ไว้เช็คขอบเขตกลุ่มสิทธิ์ */
  async departmentOf(id: string): Promise<string | null> {
    const row = await this.prisma.courses.findUnique({
      where: { id },
      select: { department_id: true },
    });
    return row?.department_id ?? null;
  }

  async findAll(
    query: ListCoursesDto,
    scope: DepartmentScope = null,
  ): Promise<ServiceResponse<PagedCourseModel>> {
    const base: Prisma.coursesWhereInput = {
      is_active: true,
      ...departmentWhere(scope),
    };
    const and: Prisma.coursesWhereInput[] = [base];
    if (query.department_id) and.push({ department_id: query.department_id });
    if (query.status_code) and.push({ statuses: { code: query.status_code } });
    if (query.assessment_type) {
      and.push({
        assessment_type: { in: assessmentValues(query.assessment_type) },
      });
    }
    const keyword = query.keyword?.trim();
    if (keyword) {
      const contains = { contains: keyword, mode: 'insensitive' as const };
      and.push({
        OR: [
          { course_code: contains },
          { name: contains },
          { description: contains },
        ],
      });
    }
    const where: Prisma.coursesWhereInput = { AND: and };

    const [rows, total_count, total, drafts, groupMode] = await Promise.all([
      this.prisma.courses.findMany({
        where,
        select: courseSelect,
        orderBy: courseOrderBy(query),
        skip: query.page * query.page_size,
        take: query.page_size,
      }),
      this.prisma.courses.count({ where }),
      // ตัวเลขสรุปของการ์ดด้านบน — นับทุกรายวิชา ไม่ขึ้นกับตัวกรอง
      this.prisma.courses.count({ where: base }),
      this.prisma.courses.count({
        where: { ...base, statuses: { code: 'DRAFT' } },
      }),
      this.prisma.courses.count({
        where: {
          ...base,
          assessment_type: {
            in: [...assessmentValues('group'), ...assessmentValues('both')],
          },
        },
      }),
    ]);

    return ServiceResponse.ok(
      {
        items: rows.map(toCourseModel),
        total_count,
        summary: {
          total,
          published: total - drafts,
          group_mode: groupMode,
          drafts,
        },
      },
      'Courses retrieved successfully',
    );
  }

  async findOne(id: string): Promise<ServiceResponse<CourseModel>> {
    return ServiceResponse.ok(
      await this.getModel(id),
      'Course retrieved successfully',
    );
  }

  async create(
    input: CreateCourseDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<CourseModel>> {
    const dto = await resolveStatusCodes(this.prisma, this.normalize(input));
    await this.ensureDepartmentExists(dto.department_id);
    await this.ensureUnique(dto.department_id, dto.course_code, dto.name);

    const created = await this.auditLog.track(
      {
        ...AUDIT_EVENT.COURSE_CREATED,
        description: `course_code=${dto.course_code} name=${dto.name}`,
        actor: this.actorOf(actor),
      },
      () =>
        this.prisma.courses.create({
          data: {
            department_id: dto.department_id,
            status_id: dto.status_id,
            course_code: dto.course_code,
            name: dto.name,
            description: dto.description ?? null,
            assessment_type: dto.assessment_type ?? 'both',
            is_active: dto.is_active ?? true,
            created_by: actor.username,
            created_at: nowLocal(),
          },
          select: { id: true },
        }),
      (result) => result.id,
    );

    return ServiceResponse.created(
      await this.getModel(created.id),
      'Course created successfully',
    );
  }

  async update(
    id: string,
    input: UpdateCourseDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<CourseModel>> {
    const dto = await resolveStatusCodes(this.prisma, this.normalize(input));
    if (dto.department_id) {
      await this.ensureDepartmentExists(dto.department_id);
    }
    const current = await this.prisma.courses.findUnique({
      where: { id },
      select: {
        department_id: true,
        course_code: true,
        name: true,
        is_active: true,
      },
    });
    if (!current) {
      throw new NotFoundException('Course not found');
    }
    // ชื่อวิชาผูกกับสาขา — ย้ายสาขา หรือเปิดใช้งานคืน ต้องเช็กชื่อเดิมกับรายวิชาในสาขาปลายทางด้วย
    const departmentChanged =
      dto.department_id !== undefined &&
      dto.department_id !== current.department_id;
    const reactivating = dto.is_active === true && !current.is_active;
    await this.ensureUnique(
      dto.department_id ?? current.department_id,
      dto.course_code ?? (reactivating ? current.course_code : undefined),
      dto.name ??
        (departmentChanged || reactivating ? current.name : undefined),
      id,
    );

    const before = await this.prisma.courses.findUnique({ where: { id } });
    await this.auditLog.track(
      {
        ...AUDIT_EVENT.COURSE_UPDATED,
        entityId: id,
        actor: this.actorOf(actor),
        changes: auditChanges(before, dto),
      },
      () =>
        this.prisma.courses.update({
          where: { id },
          data: {
            ...dto,
            updated_at: nowLocal(),
            updated_by: actor.username,
          },
          select: { id: true },
        }),
    );

    return ServiceResponse.ok(
      await this.getModel(id),
      'Course updated successfully',
    );
  }

  /** ลบ (soft delete) รายวิชา */
  async remove(id: string, actor: AuthUser): Promise<ServiceResponse<null>> {
    await this.auditLog.track(
      {
        ...AUDIT_EVENT.COURSE_DELETED,
        entityId: id,
        actor: this.actorOf(actor),
      },
      async () => {
        await this.ensureExists(id);
        return this.prisma.courses.update({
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

    return ServiceResponse.empty('Course deleted successfully');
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

  /** ตัดช่องว่างหัวท้าย + รหัสวิชาเป็นตัวพิมพ์ใหญ่ เพื่อให้เช็กซ้ำได้ตรงกัน */
  private normalize<T extends UpdateCourseDto>(dto: T): T {
    return {
      ...dto,
      ...(dto.course_code !== undefined
        ? { course_code: dto.course_code.trim().toUpperCase() }
        : {}),
      ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
    };
  }

  private async getModel(id: string): Promise<CourseModel> {
    const row = await this.prisma.courses.findUnique({
      where: { id },
      select: courseSelect,
    });
    if (!row) {
      throw new NotFoundException('Course not found');
    }
    return toCourseModel(row);
  }

  private async ensureExists(id: string): Promise<void> {
    const row = await this.prisma.courses.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!row) {
      throw new NotFoundException('Course not found');
    }
  }

  private async ensureDepartmentExists(departmentId: string): Promise<void> {
    const row = await this.prisma.departments.findFirst({
      where: { id: departmentId, is_active: true },
      select: { id: true },
    });
    if (!row) {
      throw new NotFoundException('Department not found');
    }
  }

  /**
   * รหัสวิชาห้ามซ้ำกับรายวิชาที่ active ทั้งระบบ — นับทุกสถานะ (ทั้งฉบับร่างและเผยแพร่)
   * ส่วนชื่อวิชาผูกกับสาขา — ห้ามซ้ำเฉพาะในสาขาเดียวกัน (ยกเว้นตัวเอง ตอนแก้ไข)
   */
  private async ensureUnique(
    departmentId: string,
    courseCode?: string,
    name?: string,
    excludeId?: string,
  ): Promise<void> {
    if (courseCode) {
      const existing = await this.prisma.courses.findFirst({
        where: {
          course_code: courseCode,
          is_active: true,
          ...(excludeId ? { id: { not: excludeId } } : {}),
        },
        select: { id: true },
      });
      if (existing) throw new ConflictException('Course code already exists');
    }

    if (name) {
      const existing = await this.prisma.courses.findFirst({
        where: {
          department_id: departmentId,
          name,
          is_active: true,
          ...(excludeId ? { id: { not: excludeId } } : {}),
        },
        select: { id: true },
      });
      if (existing) {
        throw new ConflictException(
          'Course name already exists in this department',
        );
      }
    }
  }
}

/** ค่า assessment_type ในฐานข้อมูลมีทั้งรหัสและชื่อภาษาไทย (ข้อมูลเก่า) */
const ASSESSMENT_LABELS: Record<string, string> = {
  individual: 'รายบุคคล',
  group: 'เป็นกลุ่ม',
  both: 'ได้ทั้งสองแบบ',
};
function assessmentValues(code: string): string[] {
  return ASSESSMENT_LABELS[code] ? [code, ASSESSMENT_LABELS[code]] : [code];
}

/** ลำดับตามหัวคอลัมน์ที่กด — ไม่ระบุ = รหัสวิชา ก–ฮ */
function courseOrderBy(
  query: ListCoursesDto,
): Prisma.coursesOrderByWithRelationInput[] {
  const dir = query.sort_dir;
  switch (query.sort_field) {
    case 'name':
      return [{ name: dir }];
    case 'department':
      return [{ departments: { name: dir } }, { course_code: 'asc' }];
    case 'assessment_type':
      return [{ assessment_type: dir }, { course_code: 'asc' }];
    case 'description':
      return [{ description: { sort: dir, nulls: 'last' } }];
    case 'status':
      return [{ statuses: { name: dir } }, { course_code: 'asc' }];
    case 'course_code':
      return [{ course_code: dir }];
    default:
      return [{ course_code: 'asc' }];
  }
}
