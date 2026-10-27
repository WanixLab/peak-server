import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { nowLocal } from '../../../common/time.util';
import { AUDIT_ACTOR_TYPE, AUDIT_EVENT } from '../../../constants';
import { PrismaService } from '../../../database/prisma.service';
import { ServiceResponse } from '../../../response';
import { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import { AuditLogService } from '../../activity-logs/audit-log/audit-log.service';
import { CreateAcademicTermDto } from './dto/create-academic-term.dto';
import { ListAcademicTermsDto } from './dto/list-academic-terms.dto';
import { SemesterInputDto } from './dto/semester-input.dto';
import { UpdateAcademicTermDto } from './dto/update-academic-term.dto';
import {
  AcademicTermModel,
  PagedAcademicTermModel,
} from './entity/academic-term.model';
import { toAcademicTermModel } from './mapper/academic-term.mapper';
import { academicTermSelect } from './select/academic-term.select';

// ปีการศึกษา + ภาคเรียนจัดการเป็นชุดเดียว (หน้าบ้านบันทึกพร้อมกันในฟอร์มเดียว)
// ทุก mutation จึงเขียนทั้ง academic_years และ semesters ในทรานแซกชันเดียว
@Injectable()
export class AcademicTermService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  /** ปีการศึกษาที่ active พร้อมภาคเรียนของแต่ละปี เรียงปีล่าสุดขึ้นก่อน */
  async findAll(
    query: ListAcademicTermsDto,
  ): Promise<ServiceResponse<PagedAcademicTermModel>> {
    const where: Prisma.academic_yearsWhereInput = { is_active: true };
    if (query.year) {
      where.year = query.year;
    }

    const [rows, total_count] = await Promise.all([
      this.prisma.academic_years.findMany({
        where,
        select: academicTermSelect,
        orderBy: { year: 'desc' },
        skip: query.page * query.page_size,
        take: query.page_size,
      }),
      this.prisma.academic_years.count({ where }),
    ]);

    return ServiceResponse.ok(
      { items: rows.map(toAcademicTermModel), total_count },
      'Academic terms retrieved successfully',
    );
  }

  async findOne(id: string): Promise<ServiceResponse<AcademicTermModel>> {
    return ServiceResponse.ok(
      await this.getModel(id),
      'Academic term retrieved successfully',
    );
  }

  /** สร้างปีการศึกษาพร้อมภาคเรียน (ถ้ามี) */
  async create(
    dto: CreateAcademicTermDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<AcademicTermModel>> {
    const semesters = dto.semesters ?? [];
    this.validateSemesters(semesters);
    await this.ensureYearAvailable(dto.year);

    const created = await this.auditLog.track(
      {
        ...AUDIT_EVENT.ACADEMIC_TERM_CREATED,
        description: `year=${dto.year} semesters=${semesters.length}`,
        actor: this.actorOf(actor),
      },
      () => {
        const now = nowLocal();
        return this.prisma.academic_years.create({
          data: {
            year: dto.year,
            is_active: dto.is_active ?? true,
            created_by: actor.username,
            created_at: now,
            semesters: {
              create: semesters.map((semester) => ({
                ...this.semesterData(semester),
                created_by: actor.username,
                created_at: now,
              })),
            },
          },
          select: { id: true },
        });
      },
      (result) => result.id,
    );

    return ServiceResponse.created(
      await this.getModel(created.id),
      'Academic term created successfully',
    );
  }

  /**
   * แก้ไขปีการศึกษา — ถ้าส่ง semesters มาจะ sync ทั้งชุด:
   * มี id = แก้ไข, ไม่มี id = เพิ่มใหม่, ภาคเรียนเดิมที่ไม่ถูกส่งมา = soft delete
   */
  async update(
    id: string,
    dto: UpdateAcademicTermDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<AcademicTermModel>> {
    const { semesters, ...yearData } = dto;
    if (semesters) {
      this.validateSemesters(semesters);
    }
    const current = await this.prisma.academic_years.findUnique({
      where: { id },
      select: { year: true, is_active: true },
    });
    if (!current) {
      throw new NotFoundException('Academic term not found');
    }
    // เปิดใช้งานคืน → ต้องเช็กปีเดิมกับปีที่ active อยู่ด้วย (กันชน unique index แล้วกลายเป็น 500)
    const reactivating = yearData.is_active === true && !current.is_active;
    const year = yearData.year ?? (reactivating ? current.year : undefined);
    if (year !== undefined) {
      await this.ensureYearAvailable(year, id);
    }

    await this.auditLog.track(
      {
        ...AUDIT_EVENT.ACADEMIC_TERM_UPDATED,
        entityId: id,
        actor: this.actorOf(actor),
        changes: [
          ...Object.entries(yearData).map(([field, value]) => ({
            field,
            newValue: value == null ? null : String(value),
          })),
          ...(semesters
            ? [
                {
                  field: 'semesters',
                  newValue: semesters
                    .map((s) => `${s.name}:${s.start_date}~${s.end_date}`)
                    .join(', '),
                },
              ]
            : []),
        ],
      },
      () => {
        const now = nowLocal();
        const audit = { updated_at: now, updated_by: actor.username };

        return this.prisma.$transaction(async (tx) => {
          if (semesters) {
            await this.syncSemesters(tx, id, semesters, actor, now);
          }
          return tx.academic_years.update({
            where: { id },
            data: { ...yearData, ...audit },
            select: { id: true },
          });
        });
      },
    );

    return ServiceResponse.ok(
      await this.getModel(id),
      'Academic term updated successfully',
    );
  }

  /** ลบ (soft delete) ปีการศึกษา พร้อมภาคเรียนทั้งหมดของปีนั้น */
  async remove(id: string, actor: AuthUser): Promise<ServiceResponse<null>> {
    await this.auditLog.track(
      {
        ...AUDIT_EVENT.ACADEMIC_TERM_DELETED,
        entityId: id,
        actor: this.actorOf(actor),
      },
      async () => {
        await this.ensureExists(id);
        const data = {
          is_active: false,
          updated_at: nowLocal(),
          updated_by: actor.username,
        };
        const [, year] = await this.prisma.$transaction([
          this.prisma.semesters.updateMany({
            where: { academic_year_id: id, is_active: true },
            data,
          }),
          this.prisma.academic_years.update({
            where: { id },
            data,
            select: { id: true },
          }),
        ]);
        return year;
      },
    );

    return ServiceResponse.empty('Academic term deleted successfully');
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

  private semesterData(semester: SemesterInputDto) {
    return {
      name: semester.name,
      start_date: new Date(semester.start_date),
      end_date: new Date(semester.end_date),
    };
  }

  private async syncSemesters(
    tx: Prisma.TransactionClient,
    academicYearId: string,
    semesters: SemesterInputDto[],
    actor: AuthUser,
    now: Date,
  ): Promise<void> {
    const existing = await tx.semesters.findMany({
      where: { academic_year_id: academicYearId, is_active: true },
      select: { id: true },
    });
    const existingIds = new Set(existing.map((row) => row.id));

    const unknown = semesters.find((s) => s.id && !existingIds.has(s.id));
    if (unknown) {
      throw new BadRequestException(
        `Semester ${unknown.id} does not belong to this academic term`,
      );
    }

    const keptIds = new Set(semesters.flatMap((s) => (s.id ? [s.id] : [])));
    const removedIds = [...existingIds].filter((sid) => !keptIds.has(sid));
    const audit = { updated_at: now, updated_by: actor.username };

    if (removedIds.length) {
      await tx.semesters.updateMany({
        where: { id: { in: removedIds } },
        data: { is_active: false, ...audit },
      });
    }

    for (const semester of semesters) {
      if (semester.id) {
        await tx.semesters.update({
          where: { id: semester.id },
          data: { ...this.semesterData(semester), ...audit },
        });
      } else {
        await tx.semesters.create({
          data: {
            ...this.semesterData(semester),
            academic_year_id: academicYearId,
            created_by: actor.username,
            created_at: now,
          },
        });
      }
    }
  }

  /**
   * วันสิ้นสุดต้องไม่ก่อนวันเริ่ม, ชื่อภาคเรียนต้องไม่ซ้ำกันในปีเดียวกัน
   * และ id ที่ส่งมาต้องไม่ซ้ำ (กัน update แถวเดิมสองครั้งจนค่าหลังทับค่าแรก)
   *
   * start_date / end_date ผ่าน DTO มาเป็น YYYY-MM-DD แล้ว จึงเทียบแบบ string ได้
   */
  private validateSemesters(semesters: SemesterInputDto[]): void {
    const names = new Set<string>();
    // นับเฉพาะรายการที่มี id — ภาคเรียนใหม่หลายรายการที่ไม่มี id ต้องเพิ่มได้ตามปกติ
    const ids = new Set<string>();
    for (const semester of semesters) {
      if (semester.id) {
        if (ids.has(semester.id)) {
          throw new BadRequestException(`Duplicate semester id ${semester.id}`);
        }
        ids.add(semester.id);
      }
      if (semester.end_date < semester.start_date) {
        throw new BadRequestException(
          `end_date of "${semester.name}" must not be before start_date`,
        );
      }
      const name = semester.name.trim();
      if (names.has(name)) {
        throw new BadRequestException(`Duplicate semester "${name}"`);
      }
      names.add(name);
    }
    this.ensureNoOverlap(semesters);
  }

  /**
   * ช่วงวันที่ของแต่ละภาคเรียนในปีเดียวกันต้องไม่ทับกัน (นับวันเริ่ม/วันสิ้นสุดรวมด้วย
   * จึงห้ามวันสิ้นสุดของภาคหนึ่งตรงกับวันเริ่มของอีกภาค) — เรียงตามวันเริ่มแล้วเทียบคู่ติดกัน
   */
  private ensureNoOverlap(semesters: SemesterInputDto[]): void {
    const sorted = [...semesters].sort((a, b) =>
      a.start_date.localeCompare(b.start_date),
    );
    for (let i = 1; i < sorted.length; i++) {
      const previous = sorted[i - 1];
      const current = sorted[i];
      if (current.start_date <= previous.end_date) {
        const currentName = current.name.trim();
        const previousName = previous.name.trim();
        throw new BadRequestException(
          `ช่วงวันที่ของ "${currentName}" ทับกับ "${previousName}" ` +
            `(${previousName} สิ้นสุดวันที่ ${this.toThaiDate(previous.end_date)}) ` +
            `กรุณาเลือกวันเริ่มของ "${currentName}" หลังวันที่ ${this.toThaiDate(previous.end_date)}`,
        );
      }
    }
  }

  /** YYYY-MM-DD → DD/MM/พ.ศ. สำหรับข้อความที่แสดงให้ผู้ใช้อ่าน */
  private toThaiDate(date: string): string {
    const [year, month, day] = date.split('-');
    return `${day}/${month}/${Number(year) + 543}`;
  }

  /** ปีการศึกษาต้องไม่ซ้ำกับปีที่ active อยู่ (ยกเว้นตัวเอง ตอนแก้ไข) */
  private async ensureYearAvailable(
    year: number,
    excludeId?: string,
  ): Promise<void> {
    const row = await this.prisma.academic_years.findFirst({
      where: {
        year,
        is_active: true,
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      select: { id: true },
    });
    if (row) {
      throw new ConflictException('Academic year already exists');
    }
  }

  private async getModel(id: string): Promise<AcademicTermModel> {
    const row = await this.prisma.academic_years.findUnique({
      where: { id },
      select: academicTermSelect,
    });
    if (!row) {
      throw new NotFoundException('Academic term not found');
    }
    return toAcademicTermModel(row);
  }

  private async ensureExists(id: string): Promise<void> {
    const row = await this.prisma.academic_years.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!row) {
      throw new NotFoundException('Academic term not found');
    }
  }
}
