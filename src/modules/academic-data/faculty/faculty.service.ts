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
import { CreateFacultyDto } from './dto/create-faculty.dto';
import { UpdateFacultyDto } from './dto/update-faculty.dto';
import { FacultyWithDepartmentsModel } from './entity/faculty-with-departments.model';
import { FacultyModel, PagedFacultyModel } from './entity/faculty.model';
import {
  toFacultyModel,
  toFacultyWithDepartmentsModel,
} from './mapper/faculty.mapper';
import {
  facultySelect,
  facultyWithDepartmentsSelect,
} from './select/faculty.select';

@Injectable()
export class FacultyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  /** รายการคณะที่ active เท่านั้น เรียงล่าสุดขึ้นก่อนเสมอ + แบ่งหน้า/ค้นหา */
  async findAll(
    query: PaginationQueryDto,
  ): Promise<ServiceResponse<PagedFacultyModel>> {
    const where: Prisma.facultiesWhereInput = { is_active: true };
    if (query.keyword) {
      where.OR = [
        { code: { contains: query.keyword, mode: 'insensitive' } },
        { name: { contains: query.keyword, mode: 'insensitive' } },
      ];
    }

    const [rows, total_count] = await Promise.all([
      this.prisma.faculties.findMany({
        where,
        select: facultySelect,
        orderBy: { created_at: 'desc' },
        skip: query.page * query.page_size,
        take: query.page_size,
      }),
      this.prisma.faculties.count({ where }),
    ]);

    return ServiceResponse.ok(
      { items: rows.map(toFacultyModel), total_count },
      'Faculties retrieved successfully',
    );
  }

  /** คณะที่ active ทั้งหมดพร้อมภาควิชา/สาขา ในเส้นเดียว (ไม่แบ่งหน้า) — รวมคณะที่ยังไม่มีภาควิชา */
  async findAllWithDepartments(): Promise<
    ServiceResponse<FacultyWithDepartmentsModel[]>
  > {
    const rows = await this.prisma.faculties.findMany({
      where: { is_active: true },
      select: facultyWithDepartmentsSelect,
      orderBy: { created_at: 'desc' },
    });
    return ServiceResponse.ok(
      rows.map(toFacultyWithDepartmentsModel),
      'Faculties with departments retrieved successfully',
    );
  }

  async findOne(id: string): Promise<ServiceResponse<FacultyModel>> {
    return ServiceResponse.ok(
      await this.getModel(id),
      'Faculty retrieved successfully',
    );
  }

  async create(
    dto: CreateFacultyDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<FacultyModel>> {
    await this.ensureUnique(dto.code, dto.name);

    const created = await this.auditLog.track(
      {
        ...AUDIT_EVENT.FACULTY_CREATED,
        description: `code=${dto.code} name=${dto.name}`,
        actor: this.actorOf(actor),
      },
      () =>
        this.prisma.faculties.create({
          data: {
            code: dto.code,
            name: dto.name,
            description: dto.description ?? null,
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
      'Faculty created successfully',
    );
  }

  async update(
    id: string,
    dto: UpdateFacultyDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<FacultyModel>> {
    await this.auditLog.track(
      {
        ...AUDIT_EVENT.FACULTY_UPDATED,
        entityId: id,
        actor: this.actorOf(actor),
        changes: Object.entries(dto).map(([field, value]) => ({
          field,
          newValue: value == null ? null : String(value),
        })),
      },
      async () => {
        await this.ensureExists(id);
        await this.ensureUnique(dto.code, dto.name, id);
        return this.prisma.faculties.update({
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
      await this.getModel(id),
      'Faculty updated successfully',
    );
  }

  /** ลบ (soft delete) — ลบไม่ได้ถ้ายังมีภาควิชาที่ active สังกัดอยู่ */
  async remove(id: string, actor: AuthUser): Promise<ServiceResponse<null>> {
    await this.auditLog.track(
      {
        ...AUDIT_EVENT.FACULTY_DELETED,
        entityId: id,
        actor: this.actorOf(actor),
      },
      async () => {
        await this.ensureExists(id);
        const activeDepartments = await this.prisma.departments.count({
          where: { faculty_id: id, is_active: true },
        });
        if (activeDepartments > 0) {
          throw new BadRequestException(
            'Cannot delete faculty with active departments',
          );
        }
        return this.prisma.faculties.update({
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

    return ServiceResponse.empty('Faculty deleted successfully');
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

  private async getModel(id: string): Promise<FacultyModel> {
    const row = await this.prisma.faculties.findUnique({
      where: { id },
      select: facultySelect,
    });
    if (!row) {
      throw new NotFoundException('Faculty not found');
    }
    return toFacultyModel(row);
  }

  private async ensureExists(id: string): Promise<void> {
    const row = await this.prisma.faculties.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!row) {
      throw new NotFoundException('Faculty not found');
    }
  }

  /** รหัสคณะและชื่อคณะต้องไม่ซ้ำกับคณะที่ active อยู่ (ยกเว้นตัวเอง ตอนแก้ไข) */
  private async ensureUnique(
    code?: string,
    name?: string,
    excludeId?: string,
  ): Promise<void> {
    const exclude = excludeId ? { id: { not: excludeId } } : {};

    if (code) {
      const existing = await this.prisma.faculties.findFirst({
        where: {
          code: { equals: code.trim(), mode: 'insensitive' },
          is_active: true,
          ...exclude,
        },
        select: { id: true },
      });
      if (existing) throw new ConflictException('Faculty code already exists');
    }

    if (name) {
      const existing = await this.prisma.faculties.findFirst({
        where: {
          name: { equals: name.trim(), mode: 'insensitive' },
          is_active: true,
          ...exclude,
        },
        select: { id: true },
      });
      if (existing) throw new ConflictException('Faculty name already exists');
    }
  }
}
