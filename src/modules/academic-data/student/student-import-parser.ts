import { BadRequestException } from '@nestjs/common';
import ExcelJS from 'exceljs';
import {
  ImportStudentRowDto,
  STUDENT_IMPORT_MAX_ROWS,
} from './dto/import-students.dto';
import { STUDENT_IMPORT_TEMPLATE_HEADERS } from './student-import-template';

const DATA_SHEET = 'กรอกข้อมูล';
const HEADER_ROW = 4;
/** แถวที่ 5 เป็นตัวอย่าง — ข้อมูลจริงเริ่มแถว 6 */
const FIRST_DATA_ROW = 6;
const REQUIRED_COLUMNS = 6;
/** เทมเพลตรุ่นเก่าใช้หัว “(พ.ศ.)” — ไม่รับแล้ว ระบบรับเฉพาะปี ค.ศ. */
const LEGACY_YEAR_HEADER = 'ปีที่เข้าศึกษา (พ.ศ.) *';
const TEAM_FIRST_HEADER = STUDENT_IMPORT_TEMPLATE_HEADERS[REQUIRED_COLUMNS];

/** ค่าในเซลล์ → ข้อความ (รองรับตัวเลข วันที่ rich text สูตร ลิงก์ และเซลล์ว่างทุกรูปแบบ) */
function cellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if ('richText' in value) {
    return value.richText
      .map((part) => part.text)
      .join('')
      .trim();
  }
  if ('text' in value) return cellText(value.text);
  if ('result' in value) return cellText(value.result);
  if ('error' in value) return '';
  return '';
}

/**
 * อ่าน sheet “กรอกข้อมูล” ของไฟล์นำเข้า → แถวสำหรับ validate/import
 * - 6 คอลัมน์แรกต้องตรงหัวเทมเพลต (เทมเพลตรุ่นเก่าที่หัวปีเป็น “(พ.ศ.)” ไม่รับ)
 * - คอลัมน์ทีม (G–J) อ่านเฉพาะเมื่อ G4 = “รหัสวิชา” — ไฟล์รุ่นเก่าที่ G เป็นอย่างอื่นจะไม่ส่งทีม
 */
export async function parseStudentImportFile(
  buffer: Buffer,
): Promise<ImportStudentRowDto[]> {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
  } catch {
    throw new BadRequestException('อ่านไฟล์ไม่ได้ กรุณาใช้ไฟล์ .xlsx');
  }
  const sheet = workbook.getWorksheet(DATA_SHEET);
  if (!sheet) {
    throw new BadRequestException(
      `ไม่พบชีต “${DATA_SHEET}” กรุณาใช้เทมเพลตของระบบ`,
    );
  }

  const header = (column: number) =>
    cellText(sheet.getRow(HEADER_ROW).getCell(column).value);
  if (header(REQUIRED_COLUMNS) === LEGACY_YEAR_HEADER) {
    throw new BadRequestException(
      'ไฟล์นี้เป็นเทมเพลตรุ่นเก่าที่ใช้ปี พ.ศ. — ระบบรับเฉพาะปี ค.ศ. กรุณาดาวน์โหลดเทมเพลตใหม่จากหน้านักศึกษา',
    );
  }
  const headersMatch = STUDENT_IMPORT_TEMPLATE_HEADERS.slice(
    0,
    REQUIRED_COLUMNS,
  ).every((expected, index) => header(index + 1) === expected);
  if (!headersMatch) {
    throw new BadRequestException(
      'หัวคอลัมน์แถวที่ 4 ไม่ตรงกับเทมเพลต กรุณาใช้ไฟล์ที่ดาวน์โหลดจากหน้านักศึกษา',
    );
  }
  const hasTeamColumns = header(REQUIRED_COLUMNS + 1) === TEAM_FIRST_HEADER;

  const rows: ImportStudentRowDto[] = [];
  for (let index = FIRST_DATA_ROW; index <= sheet.rowCount; index++) {
    const row = sheet.getRow(index);
    const cells = Array.from(
      { length: hasTeamColumns ? 10 : REQUIRED_COLUMNS },
      (_, column) => cellText(row.getCell(column + 1).value),
    );
    if (!cells.some(Boolean)) continue;
    const [
      student_code,
      name,
      email,
      username,
      department_code,
      admission_year,
      course_code,
      team_name,
      team_role,
      team_position,
    ] = cells;
    rows.push({
      row_number: index,
      student_code,
      name,
      email,
      username,
      department_code,
      admission_year,
      ...(course_code ? { course_code } : {}),
      ...(team_name ? { team_name } : {}),
      ...(team_role ? { team_role } : {}),
      ...(team_position ? { team_position } : {}),
    });
    if (rows.length > STUDENT_IMPORT_MAX_ROWS) {
      throw new BadRequestException(
        `นำเข้าได้ไม่เกิน ${STUDENT_IMPORT_MAX_ROWS} รายการต่อครั้ง`,
      );
    }
  }
  if (!rows.length) {
    throw new BadRequestException(
      `ไม่พบข้อมูล กรุณากรอกชีต “${DATA_SHEET}” ตั้งแต่แถวที่ ${FIRST_DATA_ROW}`,
    );
  }
  return rows;
}
