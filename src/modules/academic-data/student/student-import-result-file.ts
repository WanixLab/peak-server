import ExcelJS from 'exceljs';
import { ImportResultFileRowDto } from './dto/import-result-file.dto';

// โทนสีเดียวกับเทมเพลตนำเข้า (student-import-template.ts) และธีมของระบบ
const PRIMARY = 'FF6D28D9';
const PRIMARY_SOFT = 'FFEDE9FE';
const SUCCESS = 'FF15803D';
const SUCCESS_SOFT = 'FFDCFCE7';
const DANGER = 'FFB91C1C';
const DANGER_SOFT = 'FFFEE2E2';
const WARNING_SOFT = 'FFFEF3C7';
const MUTED = 'FF6B7280';
const BORDER = 'FFE5E7EB';

const solid = (argb: string): ExcelJS.Fill => ({
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb },
});
const thinBorder: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: BORDER } },
  bottom: { style: 'thin', color: { argb: BORDER } },
  left: { style: 'thin', color: { argb: BORDER } },
  right: { style: 'thin', color: { argb: BORDER } },
};

const COLUMNS = [
  { header: 'แถวในไฟล์', width: 11 },
  { header: 'รหัสนักศึกษา', width: 15 },
  { header: 'ชื่อ-นามสกุล', width: 28 },
  { header: 'ชื่อผู้ใช้', width: 18 },
  { header: 'อีเมล', width: 30 },
  { header: 'ทีม', width: 40 },
  { header: 'รหัสผ่านชั่วคราว', width: 22 },
  { header: 'สถานะ', width: 13 },
  { header: 'รายละเอียด', width: 52 },
];
const HEADER_ROW = 6;

/** ไฟล์ผลการนำเข้านักศึกษา (.xlsx) — สรุปยอด + ตารางผลรายแถว พร้อมรหัสผ่านชั่วคราว */
export async function buildStudentImportResultFile(
  rows: ImportResultFileRowDto[],
  importedAt: Date,
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.created = importedAt;
  const sheet = workbook.addWorksheet('ผลการนำเข้า', {
    views: [{ state: 'frozen', ySplit: HEADER_ROW }],
  });
  sheet.columns = COLUMNS.map(({ width }) => ({ width }));
  const lastColumn = String.fromCharCode(64 + COLUMNS.length);

  // ---- หัวเรื่อง ----
  sheet.mergeCells(`A1:${lastColumn}1`);
  const title = sheet.getCell('A1');
  title.value = 'ผลการนำเข้านักศึกษา';
  title.font = { bold: true, size: 16, color: { argb: 'FFFFFFFF' } };
  title.fill = solid(PRIMARY);
  title.alignment = { vertical: 'middle', indent: 1 };
  sheet.getRow(1).height = 30;

  sheet.mergeCells(`A2:${lastColumn}2`);
  const subtitle = sheet.getCell('A2');
  subtitle.value = `นำเข้าเมื่อ ${importedAt.toLocaleString(
    'th-TH-u-ca-gregory',
    {
      dateStyle: 'long',
      timeStyle: 'short',
      timeZone: 'Asia/Bangkok',
    },
  )}`;
  subtitle.font = { color: { argb: MUTED } };
  subtitle.fill = solid(PRIMARY_SOFT);
  subtitle.alignment = { indent: 1 };

  // ---- สรุปยอด ----
  const created = rows.filter((row) => row.status === 'created').length;
  const summary: [string, number, string, string][] = [
    ['ทั้งหมด', rows.length, PRIMARY, PRIMARY_SOFT],
    ['สำเร็จ', created, SUCCESS, SUCCESS_SOFT],
    ['ไม่สำเร็จ', rows.length - created, DANGER, DANGER_SOFT],
  ];
  summary.forEach(([label, count, color, soft], index) => {
    const labelCell = sheet.getCell(4, index * 2 + 1);
    const countCell = sheet.getCell(4, index * 2 + 2);
    labelCell.value = label;
    countCell.value = count;
    for (const cell of [labelCell, countCell]) {
      cell.fill = solid(soft);
      cell.font = { bold: true, color: { argb: color } };
      cell.border = thinBorder;
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
    }
  });
  sheet.mergeCells(`G4:${lastColumn}4`);
  const warning = sheet.getCell('G4');
  warning.value =
    '⚠ รหัสผ่านชั่วคราวแสดงในไฟล์นี้ครั้งเดียว ส่งให้นักศึกษาแล้วควรลบไฟล์ • ผู้ใช้ต้องเปลี่ยนรหัสผ่านเมื่อเข้าสู่ระบบครั้งแรก';
  warning.fill = solid(WARNING_SOFT);
  warning.font = { color: { argb: 'FF92400E' } };
  warning.alignment = { vertical: 'middle', wrapText: true, indent: 1 };
  sheet.getRow(4).height = 32;

  // ---- ตารางผลรายแถว ----
  const header = sheet.getRow(HEADER_ROW);
  header.values = COLUMNS.map((column) => column.header);
  header.height = 22;
  header.eachCell((cell) => {
    cell.fill = solid(PRIMARY);
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle' };
    cell.border = thinBorder;
  });

  rows.forEach((row, index) => {
    const ok = row.status === 'created';
    const line = sheet.getRow(HEADER_ROW + 1 + index);
    line.values = [
      row.row_number,
      row.student_code,
      row.name,
      row.username ?? '',
      row.email ?? '',
      row.teams ?? '',
      ok ? (row.temporary_password ?? '') : '',
      ok ? 'สำเร็จ' : 'ไม่สำเร็จ',
      row.detail ?? '',
    ];
    line.eachCell({ includeEmpty: true }, (cell, column) => {
      cell.border = thinBorder;
      cell.alignment = {
        vertical: 'top',
        wrapText: column === 6 || column === 9,
      };
      if (index % 2 === 1) cell.fill = solid('FFF9FAFB');
    });
    const status = line.getCell(8);
    status.fill = solid(ok ? SUCCESS_SOFT : DANGER_SOFT);
    status.font = { bold: true, color: { argb: ok ? SUCCESS : DANGER } };
    status.alignment = { horizontal: 'center', vertical: 'top' };
    if (ok && row.temporary_password) {
      line.getCell(7).font = { name: 'Consolas', bold: true };
    }
    if (!ok) line.getCell(9).font = { color: { argb: DANGER } };
  });
  // รหัส/ชื่อผู้ใช้/รหัสผ่านเป็นข้อความ — กัน Excel แปลงเป็นตัวเลขหรือตัดเลข 0
  for (const column of [2, 4, 7]) sheet.getColumn(column).numFmt = '@';
  sheet.autoFilter = {
    from: { row: HEADER_ROW, column: 1 },
    to: { row: HEADER_ROW + rows.length, column: COLUMNS.length },
  };

  return Buffer.from(await workbook.xlsx.writeBuffer());
}
