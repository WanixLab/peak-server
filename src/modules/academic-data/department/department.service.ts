import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';
import { nowLocal } from '../../../common/time.util';
import { AUDIT_ACTOR_TYPE, AUDIT_EVENT } from '../../../constants';
import { PrismaService } from '../../../database/prisma.service';
import { ServiceResponse } from '../../../response';
import { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import { AuditLogService } from '../../activity-logs/audit-log/audit-log.service';
import { CreateDepartmentDto } from './dto/create-department.dto';
import { UpdateDepartmentDto } from './dto/update-department.dto';
import {
  DepartmentModel,
  PagedDepartmentModel,
} from './entity/department.model';
import { toDepartmentModel } from './mapper/department.mapper';
import { departmentSelect } from './select/department.select';

@Injectable()
export class DepartmentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  /** รายการภาควิชาที่ active เท่านั้น เรียงล่าสุดขึ้นก่อนเสมอ + แบ่งหน้า/ค้นหา */
  async findAll(
    query: PaginationQueryDto,
  ): Promise<ServiceResponse<PagedDepartmentModel>> {
    const where: Prisma.departmentsWhereInput = { is_active: true };
    if (query.keyword) {
      where.OR = [
        { code: { contains: query.keyword, mode: 'insensitive' } },
        { name: { contains: query.keyword, mode: 'insensitive' } },
      ];
    }

    const [rows, total_count] = await Promise.all([
      this.prisma.departments.findMany({
        where,
        select: departmentSelect,
        orderBy: { created_at: 'desc' },
        skip: query.page * query.page_size,
        take: query.page_size,
      }),
      this.prisma.departments.count({ where }),
    ]);

    return ServiceResponse.ok(
      { items: rows.map(toDepartmentModel), total_count },
      'Departments retrieved successfully',
    );
  }

  async findOne(id: string): Promise<ServiceResponse<DepartmentModel>> {
    return ServiceResponse.ok(
      await this.getModel(id),
      'Department retrieved successfully',
    );
  }

  async create(
    dto: CreateDepartmentDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<DepartmentModel>> {
    await this.ensureFacultyExists(dto.faculty_id);

    const created = await this.auditLog.track(
      {
        ...AUDIT_EVENT.DEPARTMENT_CREATED,
        description: `code=${dto.code} name=${dto.name}`,
        actor: this.actorOf(actor),
      },
      () =>
        this.prisma.departments.create({
          data: {
            faculty_id: dto.faculty_id,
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
      'Department created successfully',
    );
  }

  async update(
    id: string,
    dto: UpdateDepartmentDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<DepartmentModel>> {
    if (dto.faculty_id) {
      await this.ensureFacultyExists(dto.faculty_id);
    }

    await this.auditLog.track(
      {
        ...AUDIT_EVENT.DEPARTMENT_UPDATED,
        entityId: id,
        actor: this.actorOf(actor),
        changes: Object.entries(dto).map(([field, value]) => ({
          field,
          newValue: value == null ? null : String(value),
        })),
      },
      async () => {
        await this.ensureExists(id);
        return this.prisma.departments.update({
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
      'Department updated successfully',
    );
  }

  /** ลบ (soft delete) ภาควิชา */
  async remove(id: string, actor: AuthUser): Promise<ServiceResponse<null>> {
    await this.auditLog.track(
      {
        ...AUDIT_EVENT.DEPARTMENT_DELETED,
        entityId: id,
        actor: this.actorOf(actor),
      },
      async () => {
        await this.ensureExists(id);
        return this.prisma.departments.update({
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

    return ServiceResponse.empty('Department deleted successfully');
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

  private async getModel(id: string): Promise<DepartmentModel> {
    const row = await this.prisma.departments.findUnique({
      where: { id },
      select: departmentSelect,
    });
    if (!row) {
      throw new NotFoundException('Department not found');
    }
    return toDepartmentModel(row);
  }

  private async ensureExists(id: string): Promise<void> {
    const row = await this.prisma.departments.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!row) {
      throw new NotFoundException('Department not found');
    }
  }

  private async ensureFacultyExists(facultyId: string): Promise<void> {
    const row = await this.prisma.faculties.findUnique({
      where: { id: facultyId },
      select: { id: true },
    });
    if (!row) {
      throw new NotFoundException('Faculty not found');
    }
  }
}
