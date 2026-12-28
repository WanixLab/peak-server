/**
 * โครงเอกสารส่งออกกลางของหน้า score/view-scores/export
 * สร้างครั้งเดียวแล้วส่งให้ตัวเขียน Excel (export-xlsx.ts) / PDF (export-pdf.ts) / ตัวอย่างบนหน้าเว็บ
 */
export const EXPORT_FORMATS = ['xlsx', 'pdf'] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];
export const EXPORT_ORIENTATIONS = ['landscape', 'portrait'] as const;
export type ExportOrientation = (typeof EXPORT_ORIENTATIONS)[number];

/** จำนวนผู้ถูกประเมินที่ใส่ในตัวอย่าง — ตัวเลขสรุปยังคิดจากทุกรายการ */
export const EXPORT_PREVIEW_LIMIT = 30;

export type Tone = 'success' | 'danger' | 'info' | 'warning';
export type Cell = string | number;

export interface SheetColumn {
  header: string;
  width: number;
  align?: 'left' | 'center';
  /** เก็บเป็นข้อความ — กัน Excel แปลงรหัสเป็นตัวเลขหรือตัดเลข 0 */
  text?: boolean;
  wrap?: boolean;
  decimal?: boolean;
}

export interface SheetRow {
  cells: Cell[];
  /** สีของแต่ละช่อง (null = ปกติ) */
  tones: (Tone | null)[];
}

export interface SheetModel {
  name: string;
  title: string;
  columns: SheetColumn[];
  rows: SheetRow[];
}

export interface PdfColumn {
  header: string;
  /** สัดส่วนความกว้าง */
  weight: number;
  align?: 'left' | 'center';
}

export interface PdfCell {
  text: string;
  /** บรรทัดรองตัวเล็กสีเทา */
  sub?: string;
  tone?: Tone | null;
  bold?: boolean;
}

export interface PdfRow {
  cells: PdfCell[];
  /** ข้อความเต็มความกว้างใต้แถว (คำตอบรายข้อ) */
  note?: string;
}

export interface PdfTable {
  title: string;
  columns: PdfColumn[];
  rows: PdfRow[];
}

export interface ExportDocument {
  title: string;
  subtitle: string;
  /** ขอบเขตข้อมูลของรายงาน */
  info: [label: string, value: string][];
  /** ตัวเลขสรุป */
  stats: [label: string, value: string][];
  sheets: SheetModel[];
  tables: PdfTable[];
  /** ชื่อใต้ช่องลงนาม (ไม่ระบุ = ผู้จัดทำรายงาน, ผู้ตรวจสอบ) */
  signers?: string[];
  exportedAt: Date;
  exportedBy: string;
}

// ค่าเวลาใน DB เป็นเวลาไทยที่เก็บแบบ UTC (ดู nowLocal) — แสดงตรง ๆ ห้ามบวก +7 ซ้ำ
const format = (value: Date | null, options: Intl.DateTimeFormatOptions) =>
  value
    ? value.toLocaleString('th-TH-u-ca-buddhist', {
        ...options,
        timeZone: 'UTC',
      })
    : '';

/** "28 ธ.ค. 2569" */
export const thaiDate = (value: Date | null) =>
  format(value, { day: 'numeric', month: 'short', year: 'numeric' });

/** "28 ธันวาคม 2569" */
export const thaiLongDate = (value: Date) =>
  format(value, { day: 'numeric', month: 'long', year: 'numeric' });

export const thaiTime = (value: Date | null) =>
  format(value, { hour: '2-digit', minute: '2-digit', hour12: false });

/** "28 ธ.ค. 2569 09:13" */
export const thaiDateTime = (value: Date | null) =>
  value ? `${thaiDate(value)} ${thaiTime(value)}` : '';

/** ทศนิยมไม่เกิน 2 ตำแหน่ง, ไม่มีค่า = "-" */
export const numberText = (value: number | null | undefined) =>
  value == null
    ? '-'
    : value.toLocaleString('en-US', { maximumFractionDigits: 2 });

export const percentText = (value: number | null | undefined) =>
  value == null ? '-' : value.toFixed(1);

/** คะแนนที่ได้/คะแนนเต็ม */
export const rawScoreText = (
  score: number | null | undefined,
  max: number | null | undefined,
) =>
  score == null
    ? '-'
    : max == null
      ? numberText(score)
      : `${numberText(score)}/${numberText(max)}`;
