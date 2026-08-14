import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { ServiceResponse } from '../../../response';
import { ListAcademicTermsDto } from './dto/list-academic-terms.dto';
import {
  AcademicTermModel,
  PagedAcademicTermModel,
} from './entity/academic-term.model';
import { toAcademicTermModel } from './mapper/academic-term.mapper';
import { academicTermSelect } from './select/academic-term.select';

// master data อ่านอย่างเดียว — ปีการศึกษา/ภาคเรียนตั้งค่าผ่านฐานข้อมูลโดยตรง
// จึงไม่มี mutation และไม่ต้องบันทึก audit log ในโมดูลนี้
@Injectable()
export class AcademicTermService {
  constructor(private readonly prisma: PrismaService) {}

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
    const row = await this.prisma.academic_years.findUnique({
      where: { id },
      select: academicTermSelect,
    });
    if (!row) {
      throw new NotFoundException('Academic term not found');
    }

    return ServiceResponse.ok(
      toAcademicTermModel(row),
      'Academic term retrieved successfully',
    );
  }
}
