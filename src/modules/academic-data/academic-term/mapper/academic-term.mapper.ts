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
  return {
    id: row.id,
    name: row.name,
    start_date: toDateOnly(row.start_date),
    end_date: toDateOnly(row.end_date),
    is_active: row.is_active,
  };
}

/** ปีการศึกษา 1 รายการ → พร้อมภาคเรียน (วันที่แบบ YYYY-MM-DD) */
export function toAcademicTermModel(row: AcademicTermRow): AcademicTermModel {
  return {
    id: row.id,
    year: row.year,
    semesters: row.semesters.map(toSemesterModel),
    is_active: row.is_active,
    created_by: row.created_by,
    created_at: row.created_at,
    updated_by: row.updated_by,
    updated_at: row.updated_at,
  };
}
