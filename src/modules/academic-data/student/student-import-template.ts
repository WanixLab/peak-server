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

const HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF6D28D9' },
};
const SAMPLE_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFF3F4F6' },
};
const WHITE_BOLD: Partial<ExcelJS.Font> = {
  bold: true,
  color: { argb: 'FFFFFFFF' },
};
const TITLE_FONT: Partial<ExcelJS.Font> = { bold: true, size: 16 };
const NOTE_FONT: Partial<ExcelJS.Font> = {
  italic: true,
  color: { argb: 'FF6B7280' },
};
/** แถวข้อมูลที่ใส่ dropdown/validation ไว้ล่วงหน้า (แถว 6 ถึง 505 = 500 แถว) */
const LAST_DATA_ROW = 505;

/** ตำแหน่งคอลัมน์ของแต่ละตารางใน sheet “รหัสอ้างอิง” (หัวตารางแถว 4 ข้อมูลเริ่มแถว 5) */
const REF = {
  department: ['A', 'B', 'C'],
  course: ['E', 'F', 'G'],
  team: ['I', 'J', 'K'],
  role: ['M', 'N'],
  position: ['P'],
} as const;
const REF_FIRST_ROW = 5;
const refRange = (column: string, count: number) =>
  count
    ? `'รหัสอ้างอิง'!$${column}$${REF_FIRST_ROW}:$${column}$${REF_FIRST_ROW + count - 1}`
    : undefined;

/**
 * สร้างไฟล์เทมเพลตนำเข้านักศึกษาจากข้อมูลจริงในระบบ
 * โครงไฟล์: คำแนะนำ → รหัสอ้างอิง → กรอกข้อมูล (หัวแถว 4, ตัวอย่างแถว 5, ข้อมูลจริงเริ่มแถว 6)
 */
export async function buildStudentImportTemplate(
  data: StudentImportTemplateData,
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.created = new Date();
  addGuideSheet(workbook);
  addReferenceSheet(workbook, data);
  addDataSheet(workbook, data);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

function addGuideSheet(workbook: ExcelJS.Workbook) {
  const sheet = workbook.addWorksheet('คำแนะนำ');
  sheet.columns = [
    { width: 6 },
    { width: 34 },
    { width: 34 },
    { width: 60 },
    { width: 24 },
  ];
  sheet.getCell('A1').value = 'คู่มือการนำเข้านักศึกษา';
  sheet.getCell('A1').font = TITLE_FONT;

  sheet.getCell('A3').value = 'เริ่มต้นใช้งาน';
  sheet.getCell('A3').font = { bold: true };
  const steps = [
    [
      'ไปที่ sheet “กรอกข้อมูล” (sheet สุดท้าย)',
      'กรอกนักศึกษา 1 คนต่อ 1 แถว เริ่มตั้งแต่แถวที่ 6',
    ],
    [
      'กรอกช่องที่มี * ให้ครบ',
      '6 คอลัมน์แรกเป็นข้อมูลจำเป็น • ทีม 4 คอลัมน์ท้ายไม่ใส่ก็ได้ แต่ถ้าใส่ต้องกรอกครบทั้ง 4 ช่อง',
    ],
    [
      'เลือก “รหัสสาขา” จาก dropdown',
      'รายการสาขาทั้งหมดอยู่ใน sheet “รหัสอ้างอิง”',
    ],
    [
      '(ไม่บังคับ) เลือก “รหัสวิชา” แล้วเลือกหรือพิมพ์ “ทีม”',
      'ทีมที่ยังไม่มีในวิชานั้นจะถูกสร้างใหม่ในหน้า “กลุ่ม / ทีม” ให้อัตโนมัติ',
    ],
    [
      '(ไม่บังคับ) เลือก “บทบาทในทีม” และ “ตำแหน่งในทีม”',
      'บทบาทเลือกจาก dropdown • ตำแหน่งเลือกหรือพิมพ์เองได้ • ถ้าใส่ทีมต้องกรอกทั้งสองช่อง',
    ],
    [
      'บันทึกไฟล์ แล้วกด “นำเข้านักศึกษา” ในหน้านักศึกษา',
      'ระบบจะตรวจทุกแถวและแสดงผลให้ยืนยันก่อนบันทึก',
    ],
  ];
  steps.forEach(([step, detail], index) => {
    sheet.addRow([index + 1, step, detail]);
  });

  const tableStart = sheet.rowCount + 2;
  sheet.getCell(`A${tableStart}`).value = 'รายละเอียดข้อมูลที่ต้องกรอก';
  sheet.getCell(`A${tableStart}`).font = { bold: true };
  const header = sheet.addRow([
    '',
    'คอลัมน์',
    'รูปแบบ',
    'เงื่อนไข',
    'ตัวอย่าง',
  ]);
  header.eachCell((cell, column) => {
    if (column > 1) {
      cell.fill = HEADER_FILL;
      cell.font = WHITE_BOLD;
    }
  });
  const columns = [
    [
      'รหัสนักศึกษา *',
      'ตัวเลข 8 หลัก (เก็บเลข 0 นำหน้าได้)',
      'ต้องครบ 8 หลัก • ห้ามซ้ำในไฟล์ และห้ามซ้ำกับนักศึกษาที่มีในระบบ',
      '69000001',
    ],
    [
      'ชื่อ-นามสกุล *',
      'ข้อความ',
      'ใช้เป็นชื่อนักศึกษาและชื่อบัญชีผู้ใช้',
      'สมชาย ใจดี',
    ],
    [
      'อีเมล *',
      'อีเมล',
      'ห้ามซ้ำในไฟล์ และห้ามซ้ำกับบัญชีที่มีในระบบ',
      '69000001@go.buu.ac.th',
    ],
    [
      'ชื่อผู้ใช้ *',
      'ข้อความ',
      'ใช้เข้าสู่ระบบ ห้ามซ้ำในไฟล์ และห้ามซ้ำกับบัญชีที่มีในระบบ',
      '69000001',
    ],
    [
      'รหัสสาขา *',
      'รหัสจาก sheet “รหัสอ้างอิง”',
      'ต้องเป็นสาขาที่มีในระบบ',
      'ดู sheet “รหัสอ้างอิง”',
    ],
    [
      'ปีที่เข้าศึกษา (ค.ศ.) *',
      'ตัวเลข 4 หลัก',
      'ปี ค.ศ. (ไม่ใช่ พ.ศ.)',
      '2026',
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
      'สมาชิก / หัวหน้ากลุ่ม เท่านั้น • จำเป็นเมื่อใส่ทีม • ใช้กับทุกทีมในแถว • ที่ปรึกษากลุ่ม (อาจารย์) กำหนดในหน้า “กลุ่ม / ทีม”',
      'สมาชิก',
    ],
    [
      'ตำแหน่งในทีม',
      'เลือกจาก dropdown หรือพิมพ์เอง',
      'หน้าที่ในทีม • จำเป็นเมื่อใส่ทีม • ใช้กับทุกทีมในแถว',
      'นักพัฒนา Backend',
    ],
  ];
  columns.forEach((row) => sheet.addRow(['', ...row]));

  const notesStart = sheet.rowCount + 2;
  sheet.getCell(`A${notesStart}`).value = 'ข้อควรทราบ';
  sheet.getCell(`A${notesStart}`).font = { bold: true };
  const notes = [
    'ห้ามเปลี่ยนชื่อ sheet หรือหัวคอลัมน์แถวที่ 4 และห้ามสลับลำดับคอลัมน์',
    'แถวที่ 5 ใน sheet “กรอกข้อมูล” เป็นแถวตัวอย่าง ระบบจะข้ามแถวนั้นอัตโนมัติ',
    'นำเข้าได้ไม่เกิน 500 รายการต่อไฟล์ และขนาดไฟล์ไม่เกิน 5 MB',
    'ทุกแถวจะสร้างบัญชีผู้ใช้ใหม่ประเภท “นักศึกษา” พร้อมรหัสผ่านชั่วคราว — ดาวน์โหลดรหัสผ่านได้จากไฟล์ผลการนำเข้า',
    'ผู้ใช้ต้องเปลี่ยนรหัสผ่านเมื่อเข้าสู่ระบบครั้งแรก',
    'ช่องจำเป็นที่ยังว่างในแถวที่เริ่มกรอกแล้วจะขึ้นสีแดง — ระบบจะบอกตำแหน่งเซลล์ที่ว่างตอนตรวจไฟล์ด้วย',
    'แถวที่ผิดจะไม่ถูกบันทึก แต่แถวที่ถูกต้องยังนำเข้าได้ตามปกติ',
    'ทีมที่นำเข้าจะแสดงทันทีในหน้า “กลุ่ม / ทีม” และคอลัมน์ “สังกัดกลุ่ม” ในหน้านักศึกษา',
    'การเพิ่มเข้าทีมเดิมจะต่อจากสมาชิกเดิม ไม่ลบคนอื่นออกจากทีม',
    'กลุ่มสิทธิ์ของบัญชีกำหนดในหน้า “จัดการสิทธิ์” หลังนำเข้าแล้ว',
  ];
  notes.forEach((note) => sheet.addRow(['•', note]));
}

function addReferenceSheet(
  workbook: ExcelJS.Workbook,
  { departments, courses, teams }: StudentImportTemplateData,
) {
  const sheet = workbook.addWorksheet('รหัสอ้างอิง');
  sheet.columns = [
    { width: 14 },
    { width: 44 },
    { width: 30 },
    { width: 3 },
    { width: 14 },
    { width: 40 },
    { width: 12 },
    { width: 3 },
    { width: 34 },
    { width: 12 },
    { width: 12 },
    { width: 3 },
    { width: 16 },
    { width: 32 },
    { width: 3 },
    { width: 24 },
  ];
  sheet.getCell('A1').value = 'รหัสอ้างอิง';
  sheet.getCell('A1').font = TITLE_FONT;
  sheet.getCell('A2').value =
    'คัดลอกค่าในคอลัมน์แรกของแต่ละตารางไปใส่ sheet “กรอกข้อมูล” • ข้อมูล ณ วันที่ดาวน์โหลดไฟล์';
  sheet.getCell('A2').font = NOTE_FONT;

  const table = (
    columns: readonly string[],
    headers: string[],
    rows: (string | number)[][],
    empty: string,
  ) => {
    headers.forEach((header, index) => {
      const cell = sheet.getCell(`${columns[index]}4`);
      cell.value = header;
      cell.fill = HEADER_FILL;
      cell.font = WHITE_BOLD;
    });
    if (!rows.length && empty) {
      const cell = sheet.getCell(`${columns[0]}${REF_FIRST_ROW}`);
      cell.value = empty;
      cell.font = NOTE_FONT;
    }
    rows.forEach((row, rowIndex) =>
      row.forEach((value, index) => {
        sheet.getCell(`${columns[index]}${REF_FIRST_ROW + rowIndex}`).value =
          value;
      }),
    );
  };

  table(
    REF.department,
    ['รหัสสาขา', 'ชื่อสาขา', 'คณะ'],
    departments.map((item) => [item.code, item.name, item.faculty]),
    '— ยังไม่มีสาขาในระบบ —',
  );
  table(
    REF.course,
    ['รหัสวิชา', 'ชื่อวิชา (ใช้ทีมได้)', 'รหัสสาขา'],
    courses.map((item) => [item.code, item.name, item.department_code]),
    '— ยังไม่มีวิชาที่ประเมินแบบกลุ่ม —',
  );
  table(
    REF.team,
    ['ทีมที่มีอยู่แล้ว', 'รหัสวิชา', 'สมาชิก (คน)'],
    teams.map((item) => [item.name, item.course_code, item.members]),
    '— ยังไม่มีทีม (พิมพ์ชื่อใหม่ได้) —',
  );
  table(
    REF.role,
    ['บทบาทในทีม', 'รายละเอียด'],
    STUDENT_IMPORT_TEAM_ROLES.map(([label, detail]) => [label, detail]),
    '',
  );
  table(
    REF.position,
    ['ตัวอย่างตำแหน่ง'],
    STUDENT_IMPORT_POSITION_SUGGESTIONS.map((item) => [item]),
    '',
  );
}

function addDataSheet(
  workbook: ExcelJS.Workbook,
  { departments, courses, teams, year }: StudentImportTemplateData,
) {
  const sheet = workbook.addWorksheet('กรอกข้อมูล', {
    views: [{ state: 'frozen', ySplit: 4 }],
  });
  sheet.columns = [
    { width: 18 },
    { width: 30 },
    { width: 32 },
    { width: 20 },
    { width: 14 },
    { width: 22 },
    { width: 14 },
    { width: 32 },
    { width: 16 },
    { width: 24 },
  ];
  sheet.getCell('A1').value = 'นำเข้านักศึกษา';
  sheet.getCell('A1').font = TITLE_FONT;
  sheet.getCell('A2').value =
    'กรอกข้อมูลจริงตั้งแต่แถวที่ 6 เป็นต้นไป • ช่องที่มี * จำเป็นต้องกรอก • ดูรายละเอียดที่ sheet “คำแนะนำ”';
  sheet.getCell('A2').font = NOTE_FONT;
  sheet.getCell('A3').value =
    'แถวที่ 5 เป็นตัวอย่าง ระบบจะไม่นำเข้าแถวนี้ • ทีมและตำแหน่งเลือกจาก dropdown หรือพิมพ์เองได้ • ทีมใหม่จะถูกสร้างให้อัตโนมัติ';
  sheet.getCell('A3').font = NOTE_FONT;

  const header = sheet.getRow(4);
  header.values = [...STUDENT_IMPORT_TEMPLATE_HEADERS];
  header.eachCell((cell) => {
    cell.fill = HEADER_FILL;
    cell.font = WHITE_BOLD;
    cell.alignment = { vertical: 'middle' };
  });
  header.height = 22;

  const sampleCourse = courses[0]?.code ?? '';
  const sample = sheet.getRow(5);
  sample.values = [
    '69000001',
    'สมชาย ใจดี',
    '69000001@go.buu.ac.th',
    '69000001',
    departments[0]?.code ?? '',
    year,
    sampleCourse,
    teams.find((team) => team.course_code === sampleCourse)?.name ?? 'ทีม A',
    STUDENT_IMPORT_TEAM_ROLES[0][0],
    STUDENT_IMPORT_POSITION_SUGGESTIONS[1],
  ];
  sample.eachCell((cell) => {
    cell.fill = SAMPLE_FILL;
    cell.font = NOTE_FONT;
  });

  // รหัส/ชื่อผู้ใช้เป็นข้อความ — กัน Excel ตัดเลข 0 นำหน้า
  for (const column of ['A', 'D']) {
    sheet.getColumn(column).numFmt = '@';
  }
  const departmentRange = refRange(REF.department[0], departments.length);
  const courseRange = refRange(REF.course[0], courses.length);
  const teamRange = refRange(REF.team[0], teams.length);
  const roleRange = refRange(REF.role[0], STUDENT_IMPORT_TEAM_ROLES.length);
  const positionRange = refRange(
    REF.position[0],
    STUDENT_IMPORT_POSITION_SUGGESTIONS.length,
  );
  // dropdown ที่พิมพ์ค่าอื่นเองได้ (ทีมใหม่ / ตำแหน่งอื่น / หลายค่าคั่นด้วย |) — ไม่ขึ้น error
  const suggest = (formula: string): ExcelJS.DataValidation => ({
    type: 'list',
    allowBlank: true,
    formulae: [formula],
    showErrorMessage: false,
  });
  for (let row = 6; row <= LAST_DATA_ROW; row++) {
    // รหัสนักศึกษา: ต้องยาว 8 ตัวและเป็นตัวเลขล้วน (คอลัมน์ A เป็นข้อความเพื่อเก็บเลข 0 นำหน้า)
    sheet.getCell(`A${row}`).dataValidation = {
      type: 'custom',
      allowBlank: true,
      formulae: [
        `AND(LEN(A${row})=8,ISNUMBER(VALUE(A${row})),ISERROR(FIND(".",A${row})))`,
      ],
      showErrorMessage: true,
      errorTitle: 'รหัสนักศึกษาไม่ถูกต้อง',
      error: 'รหัสนักศึกษาต้องเป็นตัวเลข 8 หลัก เช่น 69000001',
    };
    if (departmentRange) {
      sheet.getCell(`E${row}`).dataValidation = {
        type: 'list',
        allowBlank: true,
        formulae: [departmentRange],
        showErrorMessage: true,
        errorTitle: 'รหัสสาขาไม่ถูกต้อง',
        error: 'เลือกรหัสสาขาจาก sheet “รหัสอ้างอิง”',
      };
    }
    sheet.getCell(`F${row}`).dataValidation = {
      type: 'whole',
      operator: 'between',
      allowBlank: true,
      formulae: [MIN_ADMISSION_YEAR, maxAdmissionYear()],
      showErrorMessage: true,
      errorTitle: 'ปีไม่ถูกต้อง',
      error: `กรอกปี ค.ศ. ระหว่าง ${MIN_ADMISSION_YEAR}–${maxAdmissionYear()} เช่น 2026 (ไม่ใช่ พ.ศ. 2569)`,
    };
    if (courseRange) {
      sheet.getCell(`G${row}`).dataValidation = suggest(courseRange);
    }
    if (teamRange) sheet.getCell(`H${row}`).dataValidation = suggest(teamRange);
    if (roleRange) {
      sheet.getCell(`I${row}`).dataValidation = {
        type: 'list',
        allowBlank: true,
        formulae: [roleRange],
        showErrorMessage: true,
        errorTitle: 'บทบาทไม่ถูกต้อง',
        error: 'นักศึกษาเป็นได้แค่ สมาชิก หรือ หัวหน้ากลุ่ม',
      };
    }
    if (positionRange) {
      sheet.getCell(`J${row}`).dataValidation = suggest(positionRange);
    }
  }
  // แถวที่เริ่มกรอกแล้ว (มีค่าในช่องใดช่องหนึ่ง) แต่ช่องจำเป็น A–F ยังว่าง → ขึ้นสีแดง
  sheet.addConditionalFormatting({
    ref: `A6:F${LAST_DATA_ROW}`,
    rules: [
      {
        type: 'expression',
        priority: 1,
        formulae: ['AND(COUNTA($A6:$J6)>0,LEN(TRIM(A6))=0)'],
        style: {
          fill: {
            type: 'pattern',
            pattern: 'solid',
            bgColor: { argb: 'FFFECACA' },
          },
        },
      },
    ],
  });
  // ทีม: เริ่มกรอกช่องใดใน G–J แล้ว ช่องทีมที่ยังว่างขึ้นสีแดง
  sheet.addConditionalFormatting({
    ref: `G6:J${LAST_DATA_ROW}`,
    rules: [
      {
        type: 'expression',
        priority: 2,
        formulae: ['AND(COUNTA($G6:$J6)>0,LEN(TRIM(G6))=0)'],
        style: {
          fill: {
            type: 'pattern',
            pattern: 'solid',
            bgColor: { argb: 'FFFECACA' },
          },
        },
      },
    ],
  });
  workbook.views = [
    {
      activeTab: 2,
      x: 0,
      y: 0,
      width: 10000,
      height: 20000,
      firstSheet: 0,
      visibility: 'visible',
    },
  ];
}
