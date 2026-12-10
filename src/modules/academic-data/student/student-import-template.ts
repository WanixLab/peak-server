import ExcelJS from 'exceljs';
import { maxAdmissionYear, MIN_ADMISSION_YEAR } from './admission-year';

/** หัวคอลัมน์แถวที่ 4 ของ sheet “กรอกข้อมูล” — หน้าบ้านเช็กหัวนี้ตอนอ่านไฟล์ */
export const STUDENT_IMPORT_TEMPLATE_HEADERS = [
  'รหัสนักศึกษา *',
  'ชื่อ-นามสกุล *',
  'อีเมล *',
  'ชื่อผู้ใช้ *',
  'รหัสสาขา *',
  'ปีที่เข้าศึกษา (ค.ศ.) *',
  'รหัสวิชา',
  'ทีม',
  'บทบาทในทีม',
  'ตำแหน่งในทีม',
] as const;

/**
 * ป้ายบทบาทใน dropdown — ตรงกับที่ backend แปลงเป็น user_types.code
 * ผู้ที่นำเข้าเป็นนักศึกษาทั้งหมด จึงไม่มี “ที่ปรึกษากลุ่ม” (บทบาทของอาจารย์)
 */
export const STUDENT_IMPORT_TEAM_ROLES = [
  ['สมาชิก', 'สมาชิกทีม'],
  ['หัวหน้ากลุ่ม', 'หัวหน้าทีม แนะนำ 1 คนต่อทีม'],
] as const;

/** ตัวอย่างตำแหน่งใน dropdown — พิมพ์ค่าอื่นเองได้ */
export const STUDENT_IMPORT_POSITION_SUGGESTIONS = [
  'นักพัฒนา Frontend',
  'นักพัฒนา Backend',
  'Full-stack Developer',
  'UI/UX Designer',
  'นักวิเคราะห์ระบบ',
  'ผู้ทดสอบระบบ',
  'DevOps',
  'ผู้จัดทำเอกสาร',
  'Project Manager',
  'Product Owner',
] as const;

export interface TemplateDepartment {
  code: string;
  name: string;
  faculty: string;
}

export interface TemplateCourse {
  code: string;
  name: string;
  /** รหัสสาขาเจ้าของวิชา — นักศึกษาเข้าทีมได้เฉพาะวิชาของสาขาตัวเอง */
  department_code: string;
}

export interface TemplateTeam {
  name: string;
  course_code: string;
  members: number;
}

export interface StudentImportTemplateData {
  departments: TemplateDepartment[];
  /** รายวิชาที่ใช้ทีมได้ (ประเมินแบบกลุ่ม หรือทั้งสองแบบ) */
  courses: TemplateCourse[];
  /** ทีมที่มีอยู่แล้วในหน้ากลุ่ม/ทีม */
  teams: TemplateTeam[];
  year: number;
}

/* ---------- สไตล์ (โครงเดียวกับเทมเพลตนำเข้าผู้ใช้ แต่โทนม่วงของ PEAK) ---------- */
const COLOR = {
  primary: 'FF6D28D9',
  primaryDark: 'FF4C1D95',
  optional: 'FF8B5CF6',
  primaryLight: 'FFEDE9FE',
  primarySoft: 'FFF5F3FF',
  amber: 'FFB06000',
  amberBg: 'FFFFF8E1',
  red: 'FFD93025',
  redBg: 'FFFCE8E6',
  greyText: 'FF5F6368',
  greyBg: 'FFF1F3F4',
  border: 'FFDADCE0',
  borderLight: 'FFE8EAED',
  white: 'FFFFFFFF',
} as const;
const FONT_NAME = 'TH Sarabun New';
const FONT_SIZE = 16;

const fill = (argb: string): ExcelJS.Fill => ({
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb },
});
const font = (
  options: Partial<ExcelJS.Font> & { argb?: string } = {},
): Partial<ExcelJS.Font> => {
  const { argb, ...rest } = options;
  return {
    name: FONT_NAME,
    size: FONT_SIZE,
    ...rest,
    ...(argb ? { color: { argb } } : {}),
  };
};
const box = (argb: string = COLOR.border): Partial<ExcelJS.Borders> => {
  const side: Partial<ExcelJS.Border> = { style: 'thin', color: { argb } };
  return { top: side, left: side, bottom: side, right: side };
};
const MIDDLE: Partial<ExcelJS.Alignment> = { vertical: 'middle' };
const WRAP: Partial<ExcelJS.Alignment> = { vertical: 'middle', wrapText: true };
const CENTER: Partial<ExcelJS.Alignment> = {
  vertical: 'middle',
  horizontal: 'center',
  wrapText: true,
};

/** แถวข้อมูลที่ใส่ dropdown/validation ไว้ล่วงหน้า (แถว 6 ถึง 505 = 500 แถว) */
const FIRST_DATA_ROW = 6;
const LAST_DATA_ROW = 505;
/** จำนวนคอลัมน์จำเป็น (A–F) — ที่เหลือเป็นข้อมูลทีม (ไม่บังคับ) */
const REQUIRED_COLUMNS = 6;

/** รายการ dropdown เก็บในคอลัมน์ซ่อนท้าย sheet “กรอกข้อมูล” (แบบเดียวกับเทมเพลตผู้ใช้) เริ่มแถว 1 */
const LIST_COLUMN = {
  department: 'L',
  course: 'M',
  team: 'N',
  role: 'O',
  position: 'P',
} as const;
const listRange = (column: string, count: number) =>
  count ? `$${column}$1:$${column}$${count}` : undefined;

const sheetView = (
  extra: Partial<ExcelJS.WorksheetView> = {},
): Partial<ExcelJS.WorksheetView>[] => [{ showGridLines: false, ...extra }];
const pageSetup: Partial<ExcelJS.PageSetup> = {
  orientation: 'landscape',
  paperSize: 9,
  fitToPage: true,
  fitToWidth: 1,
  fitToHeight: 0,
  margins: {
    left: 0.4,
    right: 0.4,
    top: 0.5,
    bottom: 0.5,
    header: 0.3,
    footer: 0.3,
  },
};

/** แถบหัวเรื่องสีม่วงเต็มความกว้าง */
function banner(
  sheet: ExcelJS.Worksheet,
  range: string,
  text: string,
  size: number,
) {
  sheet.mergeCells(range);
  const cell = sheet.getCell(range.split(':')[0]);
  cell.value = text;
  cell.font = font({ bold: true, size, argb: COLOR.white });
  cell.fill = fill(COLOR.primary);
  cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
}

/** หัวข้อย่อย (ม่วงอ่อน หรือ เหลืองสำหรับข้อควรทราบ) */
function section(
  sheet: ExcelJS.Worksheet,
  row: number,
  lastColumn: string,
  text: string,
  tone: 'primary' | 'amber' = 'primary',
) {
  sheet.mergeCells(`A${row}:${lastColumn}${row}`);
  const cell = sheet.getCell(`A${row}`);
  cell.value = text;
  cell.font = font({
    bold: true,
    size: 18,
    argb: tone === 'primary' ? COLOR.primaryDark : COLOR.amber,
  });
  cell.fill = fill(tone === 'primary' ? COLOR.primaryLight : COLOR.amberBg);
  cell.alignment = { vertical: 'middle', indent: 1 };
  sheet.getRow(row).height = 26;
}

/** ความสูงแถวโดยประมาณจากความยาวข้อความที่ตัดบรรทัด */
const rowHeight = (texts: [string, number][], min = 30) =>
  Math.max(
    min,
    ...texts.map(
      ([text, width]) => Math.ceil(text.length / (width * 1.1)) * 24 + 10,
    ),
  );

/**
 * สร้างไฟล์ฐานของเทมเพลตนำเข้านักศึกษา (peak-client/public/templates/student-import-template.xlsx)
 * โครงไฟล์: คำแนะนำ → กรอกข้อมูล (หัวแถว 4, ตัวอย่างแถว 5, ข้อมูลจริงเริ่มแถว 6)
 * ข้อมูลจากระบบ (สาขา วิชา ทีม ปี) หน้าเว็บเติมตอนดาวน์โหลด จาก GET /students/import/template-data
 * สร้างไฟล์ใหม่: npm run template:student-import -- <path>
 */
export async function buildStudentImportTemplate(): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'PEAK';
  workbook.title = 'เทมเพลตนำเข้านักศึกษา';
  workbook.created = new Date();
  addGuideSheet(workbook);
  addDataSheet(workbook);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

function addGuideSheet(workbook: ExcelJS.Workbook) {
  const sheet = workbook.addWorksheet('คำแนะนำ', {
    views: sheetView(),
    pageSetup,
  });
  const widths = [24, 14, 30, 56, 24];
  sheet.columns = widths.map((width) => ({ width }));

  banner(sheet, 'A1:E2', 'คู่มือการนำเข้านักศึกษา', 20);
  sheet.getRow(1).height = 30;
  sheet.getRow(2).height = 30;

  // ----- เริ่มต้นใช้งาน -----
  section(sheet, 4, 'E', 'เริ่มต้นใช้งาน');
  const steps = [
    [
      'ไปที่ sheet “กรอกข้อมูล”',
      'กรอกนักศึกษา 1 คนต่อ 1 แถว เริ่มตั้งแต่แถวที่ 6 (แถวที่ 5 เป็นตัวอย่าง)',
    ],
    [
      'กรอกช่องที่มี * ให้ครบ',
      '6 คอลัมน์แรก (หัวสีม่วงเข้ม) เป็นข้อมูลจำเป็น • 4 คอลัมน์ทีม (หัวสีม่วงอ่อน) ไม่ใส่ก็ได้ แต่ถ้าใส่ต้องกรอกครบทั้ง 4 ช่อง',
    ],
    [
      'เลือกค่าจาก dropdown',
      'รหัสสาขา ปีที่เข้าศึกษา รหัสวิชา ทีม บทบาท และตำแหน่ง มีรายการให้เลือกจากข้อมูลในระบบ',
    ],
    [
      '(ไม่บังคับ) จัดนักศึกษาเข้าทีม',
      'เลือกรหัสวิชา แล้วเลือกหรือพิมพ์ชื่อทีม • ทีมที่ยังไม่มีในวิชานั้นจะถูกสร้างใหม่ในหน้า “กลุ่ม / ทีม” ให้อัตโนมัติ',
    ],
    [
      'บันทึกไฟล์แล้วนำเข้า',
      'กด “นำเข้านักศึกษา” ในหน้านักศึกษา ระบบจะตรวจทุกแถวและแสดงผลให้ยืนยันก่อนบันทึก',
    ],
  ];
  steps.forEach(([step, detail], index) => {
    const row = 5 + index;
    sheet.mergeCells(`B${row}:C${row}`);
    sheet.mergeCells(`D${row}:E${row}`);
    const number = sheet.getCell(`A${row}`);
    number.value = index + 1;
    number.font = font({ bold: true, size: 18, argb: COLOR.primary });
    number.fill = fill(COLOR.primarySoft);
    number.alignment = CENTER;
    const title = sheet.getCell(`B${row}`);
    title.value = step;
    title.font = font({ bold: true });
    title.alignment = WRAP;
    const text = sheet.getCell(`D${row}`);
    text.value = detail;
    text.font = font();
    text.alignment = WRAP;
    ['A', 'B', 'C', 'D', 'E'].forEach(
      (column) => (sheet.getCell(`${column}${row}`).border = box()),
    );
    sheet.getRow(row).height = rowHeight([[detail, 80]], 34);
  });

  // ----- รายละเอียดคอลัมน์ -----
  const tableStart = 5 + steps.length + 1;
  section(sheet, tableStart, 'E', 'รายละเอียดข้อมูลที่ต้องกรอก');
  const header = sheet.getRow(tableStart + 1);
  header.values = ['คอลัมน์', 'จำเป็น', 'รูปแบบ', 'เงื่อนไข', 'ตัวอย่าง'];
  header.height = 26;
  header.eachCell((cell) => {
    cell.font = font({ bold: true, argb: COLOR.white });
    cell.fill = fill(COLOR.primary);
    cell.alignment = CENTER;
    cell.border = box(COLOR.primaryDark);
  });
  const columns = [
    [
      'รหัสนักศึกษา',
      'ตัวเลข 8 หลัก',
      'ต้องครบ 8 หลัก (เก็บเลข 0 นำหน้าได้) • ห้ามซ้ำในไฟล์ และห้ามซ้ำกับนักศึกษาที่มีในระบบ',
      '69000001',
    ],
    [
      'ชื่อ-นามสกุล',
      'ข้อความ',
      'ใช้เป็นชื่อนักศึกษาและชื่อบัญชีผู้ใช้',
      'สมชาย ใจดี',
    ],
    [
      'อีเมล',
      'อีเมล',
      'ห้ามซ้ำในไฟล์ และห้ามซ้ำกับบัญชีที่มีในระบบ',
      '69000001@go.buu.ac.th',
    ],
    [
      'ชื่อผู้ใช้',
      'ข้อความ',
      'ใช้เข้าสู่ระบบ • ห้ามซ้ำในไฟล์ และห้ามซ้ำกับบัญชีที่มีในระบบ',
      '69000001',
    ],
    [
      'รหัสสาขา',
      'เลือกจาก dropdown',
      'ต้องเป็นสาขาที่เปิดใช้งานในระบบ (ดูตาราง “รหัสสาขาในระบบ” ด้านล่าง)',
      'CS',
    ],
    [
      'ปีที่เข้าศึกษา (ค.ศ.)',
      'เลือกจาก dropdown',
      `ปี ค.ศ. ระหว่าง ${MIN_ADMISSION_YEAR} ถึง ${maxAdmissionYear()} (ไม่ใช่ พ.ศ.)`,
      String(new Date().getFullYear()),
    ],
    [
      'รหัสวิชา',
      'เลือกจาก dropdown',
      'จำเป็นเมื่อใส่ทีม • ต้องเป็นวิชาที่ประเมินแบบกลุ่ม และเป็นวิชาของสาขาเดียวกับนักศึกษา • หลายทีมคั่นด้วย | ตามลำดับเดียวกับทีม (ใส่วิชาเดียว = ใช้กับทุกทีม)',
      'NS301',
    ],
    [
      'ทีม',
      'เลือกจาก dropdown หรือพิมพ์เอง',
      'ชื่อตรงกับทีมเดิมในวิชานั้น = เข้าทีมเดิม • ไม่ตรง = สร้างทีมใหม่ • หลายทีมคั่นด้วย | เช่น ทีม A|ทีม B',
      'ทีม A',
    ],
    [
      'บทบาทในทีม',
      'เลือกจาก dropdown',
      'สมาชิก หรือ หัวหน้ากลุ่ม • จำเป็นเมื่อใส่ทีม • ใช้กับทุกทีมในแถว • ที่ปรึกษากลุ่ม (อาจารย์) กำหนดในหน้า “กลุ่ม / ทีม”',
      'สมาชิก',
    ],
    [
      'ตำแหน่งในทีม',
      'เลือกจาก dropdown หรือพิมพ์เอง',
      'หน้าที่ในทีม • จำเป็นเมื่อใส่ทีม • ใช้กับทุกทีมในแถว',
      'นักพัฒนา Backend',
    ],
  ];
  columns.forEach(([name, format, rule, example], index) => {
    const required = index < REQUIRED_COLUMNS;
    const row = sheet.getRow(tableStart + 2 + index);
    row.values = [
      name,
      required ? 'จำเป็น' : 'ไม่บังคับ',
      format,
      rule,
      example,
    ];
    row.height = rowHeight([
      [rule, widths[3]],
      [format, widths[2]],
    ]);
    row.eachCell((cell, column) => {
      cell.font = font(column === 1 ? { bold: true } : {});
      cell.alignment = WRAP;
      cell.border = box();
      if (index % 2 === 1) cell.fill = fill(COLOR.primarySoft);
    });
    const badge = row.getCell(2);
    badge.alignment = CENTER;
    badge.font = font({
      bold: true,
      argb: required ? COLOR.red : COLOR.greyText,
    });
    badge.fill = fill(required ? COLOR.amberBg : COLOR.greyBg);
  });

  // ----- ข้อควรทราบ -----
  const notesStart = tableStart + 2 + columns.length + 1;
  section(sheet, notesStart, 'E', 'ข้อควรทราบ', 'amber');
  const notes = [
    'ห้ามเปลี่ยนชื่อ sheet หรือหัวคอลัมน์แถวที่ 4 และห้ามสลับลำดับคอลัมน์',
    'แถวที่ 5 ใน sheet “กรอกข้อมูล” เป็นแถวตัวอย่าง ระบบจะข้ามแถวนั้นอัตโนมัติ',
    'นำเข้าได้ไม่เกิน 500 รายการต่อไฟล์ และขนาดไฟล์ไม่เกิน 5 MB',
    'ทุกแถวจะสร้างบัญชีผู้ใช้ใหม่ประเภท “นักศึกษา” พร้อมรหัสผ่านชั่วคราว ดาวน์โหลดรหัสผ่านได้จากไฟล์ผลการนำเข้า และผู้ใช้ต้องเปลี่ยนรหัสผ่านเมื่อเข้าสู่ระบบครั้งแรก',
    'ช่องจำเป็นที่ยังว่างในแถวที่เริ่มกรอกแล้วจะขึ้นสีแดง และระบบจะบอกตำแหน่งเซลล์ที่ว่างตอนตรวจไฟล์ด้วย',
    'แถวที่ผิดจะไม่ถูกบันทึก แต่แถวที่ถูกต้องยังนำเข้าได้ตามปกติ',
    'ทีมที่นำเข้าจะแสดงทันทีในหน้า “กลุ่ม / ทีม” การเพิ่มเข้าทีมเดิมจะต่อจากสมาชิกเดิม ไม่ลบคนอื่นออกจากทีม',
    'กลุ่มสิทธิ์ของบัญชีกำหนดในหน้า “จัดการสิทธิ์” หลังนำเข้าแล้ว',
  ];
  notes.forEach((note, index) => {
    const row = notesStart + 1 + index;
    sheet.mergeCells(`B${row}:E${row}`);
    const bullet = sheet.getCell(`A${row}`);
    bullet.value = '•';
    bullet.font = font({ bold: true, argb: COLOR.amber });
    bullet.alignment = CENTER;
    const text = sheet.getCell(`B${row}`);
    text.value = note;
    text.font = font();
    text.alignment = WRAP;
    sheet.getRow(row).height = rowHeight([[note, 124]], 26);
  });

  // ----- รหัสสาขาในระบบ (แถวท้ายสุด หน้าเว็บต่อรายการสาขาใต้หัวตาราง) -----
  const departmentStart = notesStart + notes.length + 2;
  section(
    sheet,
    departmentStart,
    'E',
    'รหัสสาขาในระบบ (ณ วันที่ดาวน์โหลดไฟล์)',
  );
  const departmentHeader = sheet.getRow(departmentStart + 1);
  departmentHeader.values = ['รหัสสาขา', '', 'ชื่อสาขา', 'คณะ'];
  sheet.mergeCells(`A${departmentStart + 1}:B${departmentStart + 1}`);
  sheet.mergeCells(`D${departmentStart + 1}:E${departmentStart + 1}`);
  departmentHeader.height = 26;
  ['A', 'B', 'C', 'D', 'E'].forEach((column) => {
    const cell = departmentHeader.getCell(column);
    cell.font = font({ bold: true, argb: COLOR.white });
    cell.fill = fill(COLOR.primary);
    cell.alignment = CENTER;
    cell.border = box(COLOR.primaryDark);
  });
  // แถวต้นแบบ 2 แบบ (ปกติ / สลับสี) — หน้าเว็บใช้สไตล์ของสองแถวนี้สร้างรายการสาขา
  [
    ['-', '', 'ยังไม่มีสาขาในระบบ', '-'],
    ['', '', '', ''],
  ].forEach((values, index) => {
    const rowNumber = departmentStart + 2 + index;
    const row = sheet.getRow(rowNumber);
    row.values = values;
    row.height = 26;
    sheet.mergeCells(`A${rowNumber}:B${rowNumber}`);
    sheet.mergeCells(`D${rowNumber}:E${rowNumber}`);
    ['A', 'B', 'C', 'D', 'E'].forEach((column) => {
      const cell = row.getCell(column);
      cell.font = font(column === 'A' ? { bold: true } : {});
      cell.alignment = column === 'A' ? CENTER : WRAP;
      cell.border = box();
      if (index === 1) cell.fill = fill(COLOR.primarySoft);
    });
  });
}

function addDataSheet(workbook: ExcelJS.Workbook) {
  const sheet = workbook.addWorksheet('กรอกข้อมูล', {
    views: sheetView({
      state: 'frozen',
      ySplit: 4,
      topLeftCell: 'A6',
      activeCell: 'A6',
    }),
    pageSetup: { ...pageSetup, printTitlesRow: '4:4' },
  });
  sheet.columns = [18, 28, 30, 18, 14, 20, 14, 26, 18, 24].map((width) => ({
    width,
  }));

  banner(sheet, 'A1:J1', 'นำเข้านักศึกษา', 18);
  sheet.getRow(1).height = 34;
  sheet.mergeCells('A2:J2');
  const subtitle = sheet.getCell('A2');
  subtitle.value =
    'กรอกข้อมูลจริงตั้งแต่แถวที่ 6 เป็นต้นไป • ช่องที่มี * จำเป็นต้องกรอก • ช่องสาขา ปี วิชา ทีม บทบาท และตำแหน่ง เลือกจาก dropdown ได้ • ดูรายละเอียดที่ sheet “คำแนะนำ”';
  subtitle.font = font({ argb: COLOR.primaryDark });
  subtitle.fill = fill(COLOR.primaryLight);
  subtitle.alignment = { ...WRAP, indent: 1 };
  sheet.getRow(2).height = 30;
  sheet.mergeCells('A3:J3');
  const hint = sheet.getCell('A3');
  hint.value =
    'แถวที่ 5 เป็นตัวอย่าง ระบบจะไม่นำเข้าแถวนี้ • คอลัมน์ทีม (G–J) ไม่บังคับ แต่ถ้าใส่ต้องกรอกครบ 4 ช่อง • ทีมใหม่จะถูกสร้างให้อัตโนมัติ';
  hint.font = font({ bold: true, argb: COLOR.amber });
  hint.fill = fill(COLOR.amberBg);
  hint.alignment = { ...WRAP, indent: 1 };
  sheet.getRow(3).height = 26;

  const header = sheet.getRow(4);
  header.values = [...STUDENT_IMPORT_TEMPLATE_HEADERS];
  header.height = 30;
  header.eachCell((cell, column) => {
    const required = column <= REQUIRED_COLUMNS;
    cell.font = font({ bold: true, argb: COLOR.white });
    cell.fill = fill(required ? COLOR.primary : COLOR.optional);
    cell.alignment = CENTER;
    cell.border = box(COLOR.primaryDark);
  });

  // ค่าสาขา/ปี/วิชา/ทีมในแถวตัวอย่าง หน้าเว็บแทนด้วยข้อมูลจริงตอนดาวน์โหลด
  const sample = sheet.getRow(5);
  sample.values = [
    '69000001',
    'สมชาย ใจดี',
    '69000001@go.buu.ac.th',
    '69000001',
    'CS',
    maxAdmissionYear() - 1,
    'NS301',
    'ทีม A',
    STUDENT_IMPORT_TEAM_ROLES[0][0],
    STUDENT_IMPORT_POSITION_SUGGESTIONS[1],
  ];
  sample.height = 24;
  for (let column = 1; column <= 10; column++) {
    const cell = sample.getCell(column);
    cell.font = font({ italic: true, argb: COLOR.greyText });
    cell.fill = fill(COLOR.greyBg);
    cell.alignment = MIDDLE;
    cell.border = box();
  }

  // รหัส/ชื่อผู้ใช้เป็นข้อความ — กัน Excel ตัดเลข 0 นำหน้า
  for (const column of ['A', 'D']) {
    sheet.getColumn(column).numFmt = '@';
  }
  // รายการคงที่ (บทบาท/ตำแหน่ง) เก็บในคอลัมน์ซ่อน — สาขา วิชา ทีม หน้าเว็บเติมใน L–N ตอนดาวน์โหลด
  const writeList = (column: string, values: string[]) => {
    values.forEach((value, index) => {
      sheet.getCell(`${column}${index + 1}`).value = value;
    });
    return listRange(column, values.length)!;
  };
  for (const column of Object.values(LIST_COLUMN)) {
    sheet.getColumn(column).hidden = true;
  }
  const roleRange = writeList(
    LIST_COLUMN.role,
    STUDENT_IMPORT_TEAM_ROLES.map(([label]) => label),
  );
  const positionRange = writeList(LIST_COLUMN.position, [
    ...STUDENT_IMPORT_POSITION_SUGGESTIONS,
  ]);
  // dropdown ที่พิมพ์ค่าอื่นเองได้ (ทีมใหม่ / ตำแหน่งอื่น / หลายค่าคั่นด้วย |) — ไม่ขึ้น error
  const suggest = (formula: string): ExcelJS.DataValidation => ({
    type: 'list',
    allowBlank: true,
    formulae: [formula],
    showErrorMessage: false,
  });
  const select = (
    formula: string,
    errorTitle: string,
    error: string,
  ): ExcelJS.DataValidation => ({
    type: 'list',
    allowBlank: true,
    formulae: [formula],
    showErrorMessage: true,
    errorStyle: 'stop',
    errorTitle,
    error,
  });
  for (let row = FIRST_DATA_ROW; row <= LAST_DATA_ROW; row++) {
    const current = sheet.getRow(row);
    current.height = 26;
    for (let column = 1; column <= 10; column++) {
      const cell = current.getCell(column);
      cell.font = font();
      cell.alignment = MIDDLE;
      cell.border = box(COLOR.borderLight);
    }
  }
  // validation แบบช่วงเดียวต่อคอลัมน์ (ไม่ซ้อนกัน) — หน้าเว็บเพิ่มของสาขา ปี วิชา ทีม ตอนดาวน์โหลด
  // ExcelJS มี dataValidations.add ตอน runtime แต่ไม่ได้ประกาศใน type
  const validations = (
    sheet as unknown as {
      dataValidations: {
        add(address: string, validation: ExcelJS.DataValidation): void;
      };
    }
  ).dataValidations;
  const rows = (column: string) =>
    `${column}${FIRST_DATA_ROW}:${column}${LAST_DATA_ROW}`;
  // รหัสนักศึกษา: ต้องยาว 8 ตัวและเป็นตัวเลขล้วน (คอลัมน์ A เป็นข้อความเพื่อเก็บเลข 0 นำหน้า)
  const first = `A${FIRST_DATA_ROW}`;
  validations.add(rows('A'), {
    type: 'custom',
    allowBlank: true,
    formulae: [
      `AND(LEN(${first})=8,ISNUMBER(VALUE(${first})),ISERROR(FIND(".",${first})))`,
    ],
    showErrorMessage: true,
    errorTitle: 'รหัสนักศึกษาไม่ถูกต้อง',
    error: 'รหัสนักศึกษาต้องเป็นตัวเลข 8 หลัก เช่น 69000001',
  });
  validations.add(
    rows('I'),
    select(
      roleRange,
      'บทบาทไม่ถูกต้อง',
      'นักศึกษาเป็นได้แค่ สมาชิก หรือ หัวหน้ากลุ่ม',
    ),
  );
  validations.add(rows('J'), suggest(positionRange));
  const missing: ExcelJS.Style = {
    font: { color: { argb: COLOR.red }, bold: true },
    fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: COLOR.redBg } },
  } as ExcelJS.Style;
  // แถวที่เริ่มกรอกแล้ว (มีค่าในช่องใดช่องหนึ่ง) แต่ช่องจำเป็น A–F ยังว่าง → ขึ้นสีแดง
  sheet.addConditionalFormatting({
    ref: `A${FIRST_DATA_ROW}:F${LAST_DATA_ROW}`,
    rules: [
      {
        type: 'expression',
        priority: 1,
        formulae: [
          `AND(COUNTA($A${FIRST_DATA_ROW}:$J${FIRST_DATA_ROW})>0,LEN(TRIM(A${FIRST_DATA_ROW}))=0)`,
        ],
        style: missing,
      },
    ],
  });
  // ทีม: เริ่มกรอกช่องใดใน G–J แล้ว ช่องทีมที่ยังว่างขึ้นสีแดง
  sheet.addConditionalFormatting({
    ref: `G${FIRST_DATA_ROW}:J${LAST_DATA_ROW}`,
    rules: [
      {
        type: 'expression',
        priority: 2,
        formulae: [
          `AND(COUNTA($G${FIRST_DATA_ROW}:$J${FIRST_DATA_ROW})>0,LEN(TRIM(G${FIRST_DATA_ROW}))=0)`,
        ],
        style: missing,
      },
    ],
  });
  workbook.views = [
    {
      activeTab: 1,
      x: 0,
      y: 0,
      width: 10000,
      height: 20000,
      firstSheet: 0,
      visibility: 'visible',
    },
  ];
}
