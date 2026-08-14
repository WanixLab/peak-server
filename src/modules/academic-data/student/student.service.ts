import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { ServiceResponse } from '../../../response';
import { ListStudentsDto } from './dto/list-students.dto';
import { PagedStudentModel, StudentModel } from './entity/student.model';
import { toStudentModel } from './mapper/student.mapper';
import { studentSelect } from './select/student.select';

// master data อ่านอย่างเดียว — โปรไฟล์นักศึกษาสร้าง/แก้ไขผ่านฐานข้อมูลโดยตรง
// จึงไม่มี mutation และไม่ต้องบันทึก audit log ในโมดูลนี้
@Injectable()
export class StudentService {
  constructor(private readonly prisma: PrismaService) {}

  /** รายการนักศึกษาที่ active เท่านั้น เรียงล่าสุดขึ้นก่อน + แบ่งหน้า/ค้นหา/กรอง */
  async findAll(
    query: ListStudentsDto,
  ): Promise<ServiceResponse<PagedStudentModel>> {
    const where: Prisma.studentsWhereInput = { is_active: true };
    if (query.department_id) {
      where.department_id = query.department_id;
    }
    if (query.admission_year) {
      where.admission_year = query.admission_year;
    }
    if (query.keyword) {
      where.OR = [
        { student_code: { contains: query.keyword, mode: 'insensitive' } },
        { name: { contains: query.keyword, mode: 'insensitive' } },
      ];
    }

    const [rows, total_count] = await Promise.all([
      this.prisma.students.findMany({
        where,
        select: studentSelect,
        orderBy: { created_at: 'desc' },
        skip: query.page * query.page_size,
        take: query.page_size,
      }),
      this.prisma.students.count({ where }),
    ]);

    return ServiceResponse.ok(
      { items: rows.map(toStudentModel), total_count },
      'Students retrieved successfully',
    );
  }

  async findOne(id: string): Promise<ServiceResponse<StudentModel>> {
    const row = await this.prisma.students.findUnique({
      where: { id },
      select: studentSelect,
    });
    if (!row) {
      throw new NotFoundException('Student not found');
    }

    return ServiceResponse.ok(
      toStudentModel(row),
      'Student retrieved successfully',
    );
  }
}
