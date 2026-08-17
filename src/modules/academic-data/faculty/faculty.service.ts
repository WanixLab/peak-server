import {
  BadRequestException,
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
import { FacultyModel, PagedFacultyModel } from './entity/faculty.model';
import { toFacultyModel } from './mapper/faculty.mapper';
import { facultySelect } from './select/faculty.select';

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
}
