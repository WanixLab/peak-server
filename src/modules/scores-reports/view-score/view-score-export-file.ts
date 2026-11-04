import ExcelJS from 'exceljs';
import {
  ScoreExportRowModel,
  ViewScoreItemModel,
} from './entity/view-score.model';

// โทนสีเดียวกับไฟล์ผลการนำเข้านักศึกษา (student-import-result-file.ts)
const PRIMARY = 'FF6D28D9';
const PRIMARY_SOFT = 'FFEDE9FE';
const SUCCESS = 'FF15803D';
const SUCCESS_SOFT = 'FFDCFCE7';
const DANGER = 'FFB91C1C';
const DANGER_SOFT = 'FFFEE2E2';
const INFO = 'FF1D4ED8';
const INFO_SOFT = 'FFDBEAFE';
const WARNING = 'FFB45309';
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

const EVALUATION_TYPE_LABEL: Record<string, string> = {
  self: 'ประเมินตนเอง',
  peer: 'เพื่อนประเมิน',
  advisor: 'อาจารย์ที่ปรึกษา',
  committee: 'คณะกรรมการ',
};
const typeLabel = (type: string) => EVALUATION_TYPE_LABEL[type] ?? type;
const targetTypeLabel = (type: string) =>
  type === 'group' ? 'กลุ่ม' : 'รายบุคคล';

// ค่าเวลาใน DB เป็นเวลาไทยที่เก็บแบบ UTC (ดู nowLocal) — แสดงตรง ๆ ห้ามบวก +7 ซ้ำ
const dateTime = (value: Date | null) =>
  value
    ? value.toLocaleString('th-TH-u-ca-gregory', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'UTC',
      })
    : '';

/** ผลลัพธ์ของผู้ถูกประเมิน — ตรงกับ resultStateFor ฝั่งหน้าเว็บ */
function resultStateOf(item: ViewScoreItemModel): [string, string, string] {
  const submitted = item.evaluators.filter((e) => e.submitted_at).length;
  const total = item.evaluators.length;
  if (item.result?.is_passed === true)
    return ['ผ่านเกณฑ์', SUCCESS, SUCCESS_SOFT];
  if (item.result?.is_passed === false)
    return ['ไม่ผ่านเกณฑ์', DANGER, DANGER_SOFT];
  if (submitted > 0 && submitted === total)
    return ['ประเมินครบแล้ว', INFO, INFO_SOFT];
  if (submitted > 0) return ['ได้รับผลบางส่วน', INFO, INFO_SOFT];
  return ['รอผล', WARNING, WARNING_SOFT];
}

interface Column {
  header: string;
  width: number;
}

/** กลุ่มคอลัมน์ที่ผู้ใช้เลือกได้ในหน้าต่างส่งออก — ชื่อผู้ถูกประเมิน (และผู้ประเมิน) แสดงเสมอ */
export const EXPORT_COLUMN_GROUPS = [
  'target',
  'course',
  'assignment',
  'score',
  'result',
  'progress',
] as const;
export type ExportColumnGroup = (typeof EXPORT_COLUMN_GROUPS)[number];
export const EXPORT_SHEETS = ['summary', 'evaluators'] as const;
export type ExportSheet = (typeof EXPORT_SHEETS)[number];

export interface ExportOptions {
  sheets: ExportSheet[];
  columns: ExportColumnGroup[];
  includeAnswers: boolean;
}

type Cell = string | number;
interface ColumnDef<T> extends Column {
  /** null = แสดงเสมอ */
  group: ExportColumnGroup | 'answers' | null;
  value: (row: T) => Cell;
  wrap?: boolean;
  text?: boolean;
  decimal?: boolean;
  badge?: (row: T) => [string, string];
}

type SummaryRow = { item: ViewScoreItemModel; term: string | null };

const SUMMARY_COLUMNS: ColumnDef<SummaryRow>[] = [
  {
    header: 'ผู้ถูกประเมิน',
    width: 28,
    group: null,
    value: (r) => r.item.target.name,
  },
  {
    header: 'ประเภท',
    width: 11,
    group: 'target',
    value: (r) => targetTypeLabel(r.item.target.type),
  },
  {
    header: 'รหัส',
    width: 14,
    group: 'target',
    text: true,
    value: (r) => r.item.target.code,
  },
  {
    header: 'รหัสวิชา',
    width: 12,
    group: 'course',
    text: true,
    value: (r) => r.item.assignment.course.course_code,
  },
  {
    header: 'วิชา',
    width: 30,
    group: 'course',
    wrap: true,
    value: (r) => r.item.assignment.course.name,
  },
  {
    header: 'ภาคเรียน',
    width: 16,
    group: 'course',
    value: (r) => r.term ?? '',
  },
  {
    header: 'งานประเมิน',
    width: 32,
    group: 'assignment',
    wrap: true,
    value: (r) => r.item.assignment.title,
  },
  {
    header: 'รูปแบบ',
    width: 17,
    group: 'assignment',
    value: (r) => typeLabel(r.item.assignment.evaluation_type),
  },
  {
    header: 'คะแนนที่ได้',
    width: 12,
    group: 'score',
    decimal: true,
    value: (r) => r.item.result?.final_score ?? '',
  },
  {
    header: 'คะแนนเต็ม',
    width: 12,
    group: 'score',
    decimal: true,
    value: (r) => r.item.result?.max_score ?? '',
  },
  {
    header: 'คะแนน (%)',
    width: 12,
    group: 'score',
    decimal: true,
    value: (r) => r.item.result?.score_percent ?? '',
  },
  {
    header: 'ผลลัพธ์',
    width: 16,
    group: 'result',
    value: (r) => resultStateOf(r.item)[0],
    badge: (r) => [resultStateOf(r.item)[1], resultStateOf(r.item)[2]],
  },
  {
    header: 'ผู้ประเมินส่งแล้ว',
    width: 16,
    group: 'progress',
    value: (r) => r.item.evaluators.filter((e) => e.submitted_at).length,
  },
  {
    header: 'ผู้ประเมินทั้งหมด',
    width: 16,
    group: 'progress',
    value: (r) => r.item.evaluators.length,
  },
  {
    header: 'คำนวณล่าสุด',
    width: 20,
    group: 'progress',
    value: (r) => dateTime(r.item.result?.calculated_at ?? null),
  },
];

const EVALUATOR_COLUMNS: ColumnDef<ScoreExportRowModel>[] = [
  {
    header: 'ผู้ถูกประเมิน',
    width: 28,
    group: null,
    value: (r) => r.target_name,
  },
  {
    header: 'ประเภท',
    width: 11,
    group: 'target',
    value: (r) => targetTypeLabel(r.target_type),
  },
  {
    header: 'รหัสวิชา',
    width: 12,
    group: 'course',
    text: true,
    value: (r) => r.course_code,
  },
  {
    header: 'วิชา',
    width: 30,
    group: 'course',
    wrap: true,
    value: (r) => r.course_name,
  },
  {
    header: 'ภาคเรียน',
    width: 16,
    group: 'course',
    value: (r) => r.term ?? '',
  },
  {
    header: 'งานประเมิน',
    width: 32,
    group: 'assignment',
    wrap: true,
    value: (r) => r.title,
  },
  {
    header: 'รูปแบบ',
    width: 17,
    group: 'assignment',
    value: (r) => typeLabel(r.evaluation_type),
  },
  {
    header: 'ผู้ประเมิน',
    width: 26,
    group: null,
    value: (r) => r.evaluator_name,
  },
  {
    header: 'สถานะ',
    width: 12,
    group: 'result',
    value: (r) => (r.status === 'submitted' ? 'ส่งแล้ว' : 'ยังไม่ส่ง'),
    badge: (r) =>
      r.status === 'submitted'
        ? [SUCCESS, SUCCESS_SOFT]
        : [WARNING, WARNING_SOFT],
  },
  {
    header: 'คะแนนที่ได้',
    width: 12,
    group: 'score',
    decimal: true,
    value: (r) => r.score?.raw ?? '',
  },
  {
    header: 'คะแนนเต็ม',
    width: 12,
    group: 'score',
    decimal: true,
    value: (r) => r.score?.max ?? '',
  },
  {
    header: 'คะแนน (%)',
    width: 12,
    group: 'score',
    decimal: true,
    value: (r) => r.score?.percent ?? '',
  },
  {
    header: 'ส่งเมื่อ',
    width: 20,
    group: 'progress',
    value: (r) => dateTime(r.submitted_at),
  },
  {
    header: 'คำตอบรายข้อ',
    width: 60,
    group: 'answers',
    wrap: true,
    value: (r) => r.answers,
  },
];

const HEADER_ROW = 4;

/** หัวเรื่อง + หัวตาราง ของแต่ละ sheet */
function addSheet(
  workbook: ExcelJS.Workbook,
  name: string,
  title: string,
  columns: Column[],
  exportedAt: Date,
  count: number,
) {
  const sheet = workbook.addWorksheet(name, {
    views: [{ state: 'frozen', ySplit: HEADER_ROW }],
  });
  sheet.columns = columns.map(({ width }) => ({ width }));
  const lastColumn = String.fromCharCode(64 + columns.length);

  sheet.mergeCells(`A1:${lastColumn}1`);
  const titleCell = sheet.getCell('A1');
  titleCell.value = title;
  titleCell.font = { bold: true, size: 16, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = solid(PRIMARY);
  titleCell.alignment = { vertical: 'middle', indent: 1 };
  sheet.getRow(1).height = 30;

  sheet.mergeCells(`A2:${lastColumn}2`);
  const subtitle = sheet.getCell('A2');
  subtitle.value = `ส่งออกเมื่อ ${dateTime(exportedAt)} • ${count} รายการ`;
  subtitle.font = { color: { argb: MUTED } };
  subtitle.fill = solid(PRIMARY_SOFT);
  subtitle.alignment = { indent: 1 };

  const header = sheet.getRow(HEADER_ROW);
  header.values = columns.map((column) => column.header);
  header.height = 22;
  header.eachCell((cell) => {
    cell.fill = solid(PRIMARY);
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle' };
    cell.border = thinBorder;
  });
  sheet.autoFilter = {
    from: { row: HEADER_ROW, column: 1 },
    to: { row: HEADER_ROW + count, column: columns.length },
  };
  return sheet;
}

function styleLine(line: ExcelJS.Row, index: number, wrapColumns: number[]) {
  line.eachCell({ includeEmpty: true }, (cell, column) => {
    cell.border = thinBorder;
    cell.alignment = {
      vertical: 'top',
      wrapText: wrapColumns.includes(column),
    };
    if (index % 2 === 1) cell.fill = solid('FFF9FAFB');
  });
}

function badge(cell: ExcelJS.Cell, color: string, soft: string) {
  cell.fill = solid(soft);
  cell.font = { bold: true, color: { argb: color } };
  cell.alignment = { horizontal: 'center', vertical: 'top' };
}

/** เขียนแถวข้อมูลตามคอลัมน์ที่เลือก */
function fillSheet<T>(
  sheet: ExcelJS.Worksheet,
  columns: ColumnDef<T>[],
  rows: T[],
) {
  rows.forEach((row, index) => {
    const line = sheet.getRow(HEADER_ROW + 1 + index);
    line.values = columns.map((column) => column.value(row));
    styleLine(
      line,
      index,
      columns.flatMap((column, i) => (column.wrap ? [i + 1] : [])),
    );
    columns.forEach((column, i) => {
      if (column.badge) badge(line.getCell(i + 1), ...column.badge(row));
    });
  });
  // รหัสเป็นข้อความ — กัน Excel แปลงเป็นตัวเลขหรือตัดเลข 0
  columns.forEach((column, i) => {
    if (column.text) sheet.getColumn(i + 1).numFmt = '@';
    if (column.decimal) sheet.getColumn(i + 1).numFmt = '0.0';
  });
}

/**
 * ไฟล์ผลการประเมิน (.xlsx) — หน้า score/view-scores
 * sheet "สรุปผล" หนึ่งแถวต่อผู้ถูกประเมิน, sheet "รายผู้ประเมิน" (คำตอบรายข้อถ้าเลือก)
 * เฉพาะ sheet และกลุ่มคอลัมน์ที่ผู้ใช้เลือกไว้
 */
export async function buildViewScoreExportFile(
  items: SummaryRow[],
  evaluatorRows: ScoreExportRowModel[],
  exportedAt: Date,
  options: ExportOptions = {
    sheets: [...EXPORT_SHEETS],
    columns: [...EXPORT_COLUMN_GROUPS],
    includeAnswers: true,
  },
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.created = exportedAt;
  const picked = <T>(columns: ColumnDef<T>[]) =>
    columns.filter(
      (column) =>
        column.group === null ||
        (column.group === 'answers'
          ? options.includeAnswers
          : options.columns.includes(column.group)),
    );

  if (options.sheets.includes('summary')) {
    const columns = picked(SUMMARY_COLUMNS);
    const sheet = addSheet(
      workbook,
      'สรุปผล',
      'ผลการประเมิน',
      columns,
      exportedAt,
      items.length,
    );
    fillSheet(sheet, columns, items);
  }
  if (options.sheets.includes('evaluators')) {
    const columns = picked(EVALUATOR_COLUMNS);
    const sheet = addSheet(
      workbook,
      'รายผู้ประเมิน',
      'ผลการประเมินรายผู้ประเมิน',
      columns,
      exportedAt,
      evaluatorRows.length,
    );
    fillSheet(sheet, columns, evaluatorRows);
  }

  return Buffer.from(await workbook.xlsx.writeBuffer());
}
