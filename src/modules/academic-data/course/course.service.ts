import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { ServiceResponse } from '../../../response';
import { ListCoursesDto } from './dto/list-courses.dto';
import { CourseModel, PagedCourseModel } from './entity/course.model';
import { toCourseModel } from './mapper/course.mapper';
import { courseSelect } from './select/course.select';

// master data อ่านอย่างเดียว — การสร้าง/แก้ไขรายวิชายังทำผ่านฐานข้อมูลโดยตรง
// จึงไม่มี mutation และไม่ต้องบันทึก audit log ในโมดูลนี้
@Injectable()
export class CourseService {
  constructor(private readonly prisma: PrismaService) {}

  /** รายการรายวิชาที่ active เท่านั้น เรียงล่าสุดขึ้นก่อน + แบ่งหน้า/ค้นหา/กรองตามภาควิชา */
  async findAll(
    query: ListCoursesDto,
  ): Promise<ServiceResponse<PagedCourseModel>> {
    const where: Prisma.coursesWhereInput = { is_active: true };
    if (query.department_id) {
      where.department_id = query.department_id;
    }
    if (query.keyword) {
      where.OR = [
        { course_code: { contains: query.keyword, mode: 'insensitive' } },
        { name: { contains: query.keyword, mode: 'insensitive' } },
      ];
    }

    const [rows, total_count] = await Promise.all([
      this.prisma.courses.findMany({
        where,
        select: courseSelect,
        orderBy: { created_at: 'desc' },
        skip: query.page * query.page_size,
        take: query.page_size,
      }),
      this.prisma.courses.count({ where }),
    ]);

    return ServiceResponse.ok(
      { items: rows.map(toCourseModel), total_count },
      'Courses retrieved successfully',
    );
  }

  async findOne(id: string): Promise<ServiceResponse<CourseModel>> {
    const row = await this.prisma.courses.findUnique({
      where: { id },
      select: courseSelect,
    });
    if (!row) {
      throw new NotFoundException('Course not found');
    }

    return ServiceResponse.ok(
      toCourseModel(row),
      'Course retrieved successfully',
    );
  }
}
