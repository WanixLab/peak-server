import ExcelJS from 'exceljs';
import { SeriesTargetScoreModel } from '../../evaluation/evaluation-series/entity/evaluation-series.model';

// โทนสีเดียวกับไฟล์ผลการประเมิน (view-score-export-file.ts)
const PRIMARY = 'FF6D28D9';
const PRIMARY_SOFT = 'FFEDE9FE';
const SUCCESS = 'FF15803D';
const SUCCESS_SOFT = 'FFDCFCE7';
const DANGER = 'FFB91C1C';
const DANGER_SOFT = 'FFFEE2E2';
const MUTED = 'FF6B7280';
const BORDER = 'FFE5E7EB';
const HEADER_ROW = 4;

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

/** กลุ่มคอลัมน์ที่เลือกได้ — ชื่อผู้ถูกประเมินแสดงเสมอ */
export const SERIES_EXPORT_COLUMNS = [
  'target',
  'rounds',
  'total',
  'progress',
] as const;
export type SeriesExportColumn = (typeof SERIES_EXPORT_COLUMNS)[number];

const METHOD_LABEL: Record<string, string> = {
  SUM: 'ผลรวมคะแนน',
  AVERAGE: 'ค่าเฉลี่ยคะแนน (%)',
  WEIGHTED_SUM: 'ผลรวมถ่วงน้ำหนัก',
  WEIGHTED: 'ค่าเฉลี่ยถ่วงน้ำหนัก (%)',
};

/**
 * ไฟล์คะแนนรายครั้งของชุดเดียว (.xlsx) — แท็บ "ชุดการประเมิน" หน้า score/view-scores
 * หนึ่งแถวต่อผู้ถูกประเมิน: คะแนนแต่ละครั้ง (เขียว = ผ่าน, แดง = ไม่ผ่าน), คะแนนรวม, ความคืบหน้า
 */
export async function buildSeriesExportFile(
  series: {
    name: string;
    course: string;
    score_method: string;
    total_rounds: number | null;
  },
  targets: SeriesTargetScoreModel[],
  columns: SeriesExportColumn[],
  exportedAt: Date,
): Promise<Buffer> {
  const roundCount = Math.max(
    series.total_rounds ?? 0,
    ...targets.map((t) => t.rounds.length),
  );
  const has = (column: SeriesExportColumn) => columns.includes(column);
  const headers: { header: string; width: number }[] = [
    { header: 'ผู้ถูกประเมิน', width: 30 },
    ...(has('target')
      ? [
          { header: 'ประเภท', width: 11 },
          { header: 'รหัส', width: 14 },
        ]
      : []),
    ...(has('rounds')
      ? Array.from({ length: roundCount }, (_, i) => ({
          header: `ครั้งที่ ${i + 1} (%)`,
          width: 12,
        }))
      : []),
    ...(has('total') ? [{ header: 'คะแนนรวม (%)', width: 14 }] : []),
    ...(has('progress') ? [{ header: 'ประเมินแล้ว (ครั้ง)', width: 16 }] : []),
  ];

  const workbook = new ExcelJS.Workbook();
  workbook.created = exportedAt;
  const sheet = workbook.addWorksheet('คะแนนรายครั้ง', {
    views: [{ state: 'frozen', ySplit: HEADER_ROW, xSplit: 1 }],
  });
  sheet.columns = headers.map(({ width }) => ({ width }));
  const last = sheet.getColumn(headers.length).letter;

  sheet.mergeCells(`A1:${last}1`);
  const title = sheet.getCell('A1');
  title.value = `${series.name} ${series.course}`;
  title.font = { bold: true, size: 16, color: { argb: 'FFFFFFFF' } };
  title.fill = solid(PRIMARY);
  title.alignment = { vertical: 'middle', indent: 1 };
  sheet.getRow(1).height = 30;

  sheet.mergeCells(`A2:${last}2`);
  const subtitle = sheet.getCell('A2');
  subtitle.value = `คะแนนรวมคิดแบบ${METHOD_LABEL[series.score_method] ?? series.score_method} • ${targets.length} รายการ • ส่งออกเมื่อ ${exportedAt.toLocaleString('th-TH-u-ca-gregory', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })}`;
  subtitle.font = { color: { argb: MUTED } };
  subtitle.fill = solid(PRIMARY_SOFT);
  subtitle.alignment = { indent: 1 };

  const header = sheet.getRow(HEADER_ROW);
  header.values = headers.map((h) => h.header);
  header.height = 22;
  header.eachCell((cell) => {
    cell.fill = solid(PRIMARY);
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = thinBorder;
  });

  targets.forEach((target, index) => {
    const line = sheet.getRow(HEADER_ROW + 1 + index);
    const values: (string | number)[] = [target.target_name ?? ''];
    const roundCells: { column: number; passed: boolean | null }[] = [];
    if (has('target')) {
      values.push(
        target.target_type === 'group' ? 'กลุ่ม' : 'รายบุคคล',
        target.target_code ?? '',
      );
    }
    if (has('rounds')) {
      for (let i = 0; i < roundCount; i += 1) {
        const round = target.rounds[i];
        values.push(round?.score_percent ?? '');
        if (round?.score_percent != null)
          roundCells.push({ column: values.length, passed: round.is_passed });
      }
    }
    if (has('total')) values.push(target.total_percent ?? '');
    if (has('progress'))
      values.push(`${target.graded_rounds}/${target.total_rounds}`);
    line.values = values;
    line.eachCell({ includeEmpty: true }, (cell, column) => {
      cell.border = thinBorder;
      cell.alignment = {
        vertical: 'middle',
        horizontal: column === 1 ? 'left' : 'center',
      };
      if (typeof cell.value === 'number') cell.numFmt = '0.0';
      if (index % 2 === 1) cell.fill = solid('FFF9FAFB');
    });
    for (const { column, passed } of roundCells) {
      if (passed == null) continue;
      const cell = line.getCell(column);
      cell.fill = solid(passed ? SUCCESS_SOFT : DANGER_SOFT);
      cell.font = { bold: true, color: { argb: passed ? SUCCESS : DANGER } };
    }
  });
  if (has('target')) sheet.getColumn(3).numFmt = '@';
  sheet.autoFilter = {
    from: { row: HEADER_ROW, column: 1 },
    to: { row: HEADER_ROW + targets.length, column: headers.length },
  };

  return Buffer.from(await workbook.xlsx.writeBuffer());
}
