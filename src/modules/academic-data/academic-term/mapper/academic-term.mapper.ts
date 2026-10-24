import {
  AcademicTermModel,
  SemesterModel,
} from '../entity/academic-term.model';
import { AcademicTermRow, SemesterRow } from '../select/academic-term.select';

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

// คอลัมน์ @db.Date — prisma คืนเป็น Date เวลา 00:00 UTC จึงตัดเหลือ YYYY-MM-DD ได้ตรง ๆ
// (หน้าบ้านใช้ string วันที่แบบนี้ทั้งแสดงผลและ input type="date")
function toDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// public mappers
// ---------------------------------------------------------------------------

// แปลงวันที่ของภาคเรียนเป็น YYYY-MM-DD ตาม SemesterModel
export function toSemesterModel(row: SemesterRow): SemesterModel {
  const { start_date, end_date, ...rest } = row;
  return {
    ...rest,
    start_date: toDateOnly(start_date),
    end_date: toDateOnly(end_date),
  };
}

/** ปีการศึกษา 1 รายการ → พร้อมภาคเรียน (วันที่แบบ YYYY-MM-DD) */
export function toAcademicTermModel(row: AcademicTermRow): AcademicTermModel {
  const { semesters, ...rest } = row;
  return {
    ...rest,
    semesters: semesters.map(toSemesterModel),
  };
}
