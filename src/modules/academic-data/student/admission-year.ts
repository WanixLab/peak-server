/**
 * ปีที่เข้าศึกษาเก็บเป็น ค.ศ. — ปีที่ ≥ 2400 เกือบแน่นอนว่าเป็น พ.ศ. ที่กรอกผิด (พ.ศ. = ค.ศ. + 543)
 */
export const MIN_ADMISSION_YEAR = 2000;
/** ขอบบนแบบตายตัวสำหรับ DTO — กันปี พ.ศ. (ขอบบนตามปีปัจจุบันตรวจใน service/เทมเพลต) */
export const BUDDHIST_YEAR_FLOOR = 2400;
const BUDDHIST_OFFSET = 543;

/** ปีล่าสุดที่รับได้ — รับล่วงหน้า 1 ปีสำหรับรุ่นที่กำลังจะเข้า */
export const maxAdmissionYear = (now = new Date()) => now.getFullYear() + 1;

/** ข้อความผิดภาษาไทย หรือ undefined ถ้าปีถูกต้อง */
export function admissionYearError(year: number): string | undefined {
  if (year >= BUDDHIST_YEAR_FLOOR) {
    return `ปีที่เข้าศึกษา ${year} เป็น พ.ศ. — ต้องกรอกเป็น ค.ศ. (${year} → ${year - BUDDHIST_OFFSET})`;
  }
  const max = maxAdmissionYear();
  if (year < MIN_ADMISSION_YEAR || year > max) {
    return `ปีที่เข้าศึกษาต้องเป็น ค.ศ. ระหว่าง ${MIN_ADMISSION_YEAR}–${max}`;
  }
  return undefined;
}
