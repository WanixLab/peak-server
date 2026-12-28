import ExcelJS from 'exceljs';
import {
  ExportDocument,
  SheetModel,
  thaiDateTime,
  Tone,
} from './export-document';

const PRIMARY = 'FF6D28D9';
const HEADER_FILL = 'FFEDE9FE';
const MUTED = 'FF4B5563';
const BORDER = 'FFD1D5DB';
const FONT = 'TH Sarabun New';
const TONE: Record<Tone, string> = {
  success: 'FF15803D',
  danger: 'FFB91C1C',
  info: 'FF1D4ED8',
  warning: 'FFB45309',
};
/** แถวหัวตาราง — ด้านบนเป็นหัวเรื่อง ขอบเขตข้อมูล สรุป และผู้ออกเอกสาร */
const HEADER_ROW = 7;

const thinBorder: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: BORDER } },
  bottom: { style: 'thin', color: { argb: BORDER } },
  left: { style: 'thin', color: { argb: BORDER } },
  right: { style: 'thin', color: { argb: BORDER } },
};

/** บรรทัดใต้ชื่อรายงาน: ชื่อรอง ขอบเขตข้อมูล สรุป และผู้ออกเอกสาร */
export function headingLines(doc: ExportDocument): string[] {
  const line = (pairs: [string, string][]) =>
    pairs.map(([label, value]) => `${label}: ${value}`).join('   ');
  return [
    doc.subtitle,
    line(doc.info),
    line(doc.stats),
    `ออกเอกสารเมื่อ ${thaiDateTime(doc.exportedAt)} น. โดย ${doc.exportedBy}`,
  ];
}

function addSheet(
  workbook: ExcelJS.Workbook,
  model: SheetModel,
  doc: ExportDocument,
) {
  const { columns, rows } = model;
  const sheet = workbook.addWorksheet(model.name, {
    views: [{ state: 'frozen', ySplit: HEADER_ROW, showGridLines: false }],
    pageSetup: {
      paperSize: 9, // A4
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      horizontalCentered: true,
      printTitlesRow: `${HEADER_ROW}:${HEADER_ROW}`,
      margins: {
        left: 0.4,
        right: 0.4,
        top: 0.5,
        bottom: 0.6,
        header: 0.3,
        footer: 0.3,
      },
    },
    headerFooter: { oddFooter: '&Lระบบ PEAK&Rหน้า &P จาก &N' },
  });
  sheet.columns = columns.map(({ width }) => ({ width }));

  // หัวเอกสารไม่ผสานเซลล์ ข้อความยาวล้นไปทางขวาได้เอง
  const muted = { size: 14, color: { argb: MUTED } };
  const [subtitle, ...details] = headingLines(doc);
  const heading: [string, Partial<ExcelJS.Font>, number][] = [
    [model.title, { bold: true, size: 20, color: { argb: PRIMARY } }, 30],
    [subtitle, { size: 14, bold: true }, 21],
    ...details.map((text): [string, Partial<ExcelJS.Font>, number] => [
      text,
      muted,
      21,
    ]),
  ];
  heading.forEach(([value, font, height], index) => {
    const row = sheet.getRow(index + 1);
    row.height = height;
    row.getCell(1).value = value;
    row.getCell(1).font = { name: FONT, ...font };
    row.getCell(1).alignment = { vertical: 'middle' };
  });

  const header = sheet.getRow(HEADER_ROW);
  header.values = columns.map((column) => column.header);
  header.height = 26;
  header.eachCell((cell) => {
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: HEADER_FILL },
    };
    cell.font = {
      name: FONT,
      size: 14,
      bold: true,
      color: { argb: PRIMARY },
    };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = {
      ...thinBorder,
      top: { style: 'medium', color: { argb: PRIMARY } },
      bottom: { style: 'medium', color: { argb: PRIMARY } },
    };
  });

  rows.forEach((row, index) => {
    const line = sheet.getRow(HEADER_ROW + 1 + index);
    line.values = row.cells;
    columns.forEach((column, i) => {
      const cell = line.getCell(i + 1);
      const tone = row.tones[i];
      cell.border = thinBorder;
      cell.font = {
        name: FONT,
        size: 14,
        ...(tone && { bold: true, color: { argb: TONE[tone] } }),
      };
      cell.alignment = {
        vertical: 'top',
        horizontal: column.align ?? 'left',
        wrapText: Boolean(column.wrap),
      };
      if (column.text) cell.numFmt = '@';
      if (column.decimal) cell.numFmt = '0.0';
    });
  });
  sheet.autoFilter = {
    from: { row: HEADER_ROW, column: 1 },
    to: { row: HEADER_ROW + rows.length, column: columns.length },
  };
}

/** ไฟล์ Excel ของรายงาน — หนึ่ง sheet ต่อหนึ่ง SheetModel ตั้งค่าพิมพ์ A4 แนวนอนไว้แล้ว */
export async function renderXlsx(doc: ExportDocument): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.created = doc.exportedAt;
  workbook.creator = 'PEAK';
  workbook.title = doc.title;
  for (const sheet of doc.sheets) addSheet(workbook, sheet, doc);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
