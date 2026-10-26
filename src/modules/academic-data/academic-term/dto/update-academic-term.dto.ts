import { PartialType } from '@nestjs/swagger';
import { CreateAcademicTermDto } from './create-academic-term.dto';

// ทุก field เป็น optional (ส่งมาเฉพาะ field ที่อยากแก้)
// ถ้าส่ง semesters มา = รายการภาคเรียน "ทั้งหมด" ของปีนี้ (sync ทั้งชุด):
//   มี id → แก้ไขภาคเรียนเดิม, ไม่มี id → เพิ่มใหม่, ภาคเรียนเดิมที่ไม่อยู่ในรายการ → ลบ (soft delete)
export class UpdateAcademicTermDto extends PartialType(CreateAcademicTermDto) {}
