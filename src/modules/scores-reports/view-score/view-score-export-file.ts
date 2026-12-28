import { ViewScoreSummaryQueryDto } from './dto/view-score-summary-query.dto';
import {
  ScoreExportRowModel,
  ViewScoreItemModel,
  ViewScoreSummaryModel,
} from './entity/view-score.model';
import {
  Cell,
  ExportDocument,
  numberText,
  PdfCell,
  PdfColumn,
  PdfRow,
  percentText,
  rawScoreText,
  SheetColumn,
  SheetModel,
  thaiDate,
  thaiDateTime,
  thaiTime,
  Tone,
} from './export/export-document';
import { resultStateOf } from './mapper/view-score-summary.mapper';

const EVALUATION_TYPE_LABEL: Record<string, string> = {
  self: 'ประเมินตนเอง',
  peer: 'เพื่อนประเมิน',
  advisor: 'อาจารย์ที่ปรึกษา',
  committee: 'คณะกรรมการ',
};
export const typeLabel = (type: string) => EVALUATION_TYPE_LABEL[type] ?? type;
const targetTypeLabel = (type: string) =>
  type === 'group' ? 'กลุ่ม' : 'รายบุคคล';

const RESULT_STATE: Record<string, [label: string, tone: Tone]> = {
  PASSED: ['ผ่านเกณฑ์', 'success'],
  FAILED: ['ไม่ผ่านเกณฑ์', 'danger'],
  COMPLETED: ['ประเมินครบแล้ว', 'info'],
  PARTIAL: ['ได้รับผลบางส่วน', 'info'],
  PENDING: ['รอผล', 'warning'],
};
export const RESULT_STATE_LABEL = Object.fromEntries(
  Object.entries(RESULT_STATE).map(([state, [label]]) => [state, label]),
);
const submittedOf = (item: ViewScoreItemModel) =>
  item.evaluators.filter((e) => e.submitted_at).length;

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

interface ColumnDef<T> extends SheetColumn {
  /** null = แสดงเสมอ */
  group: ExportColumnGroup | 'answers' | null;
  value: (row: T) => Cell;
  tone?: (row: T) => Tone;
}

export type SummaryRow = { item: ViewScoreItemModel; term: string | null };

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
    align: 'center',
    value: (r) => r.item.result?.final_score ?? '',
  },
  {
    header: 'คะแนนเต็ม',
    width: 12,
    group: 'score',
    decimal: true,
    align: 'center',
    value: (r) => r.item.result?.max_score ?? '',
  },
  {
    header: 'คะแนน (%)',
    width: 12,
    group: 'score',
    decimal: true,
    align: 'center',
    value: (r) => r.item.result?.score_percent ?? '',
  },
  {
    header: 'ผลลัพธ์',
    width: 16,
    group: 'result',
    align: 'center',
    value: (r) => RESULT_STATE[resultStateOf(r.item)][0],
    tone: (r) => RESULT_STATE[resultStateOf(r.item)][1],
  },
  {
    header: 'ผู้ประเมินส่งแล้ว',
    width: 16,
    group: 'progress',
    align: 'center',
    value: (r) => submittedOf(r.item),
  },
  {
    header: 'ผู้ประเมินทั้งหมด',
    width: 16,
    group: 'progress',
    align: 'center',
    value: (r) => r.item.evaluators.length,
  },
  {
    header: 'คำนวณล่าสุด',
    width: 20,
    group: 'progress',
    value: (r) => thaiDateTime(r.item.result?.calculated_at ?? null),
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
    align: 'center',
    tone: (r) => (r.status === 'submitted' ? 'success' : 'warning'),
  },
  {
    header: 'คะแนนที่ได้',
    width: 12,
    group: 'score',
    decimal: true,
    align: 'center',
    value: (r) => r.score?.raw ?? '',
  },
  {
    header: 'คะแนนเต็ม',
    width: 12,
    group: 'score',
    decimal: true,
    align: 'center',
    value: (r) => r.score?.max ?? '',
  },
  {
    header: 'คะแนน (%)',
    width: 12,
    group: 'score',
    decimal: true,
    align: 'center',
    value: (r) => r.score?.percent ?? '',
  },
  {
    header: 'ส่งเมื่อ',
    width: 20,
    group: 'progress',
    value: (r) => thaiDateTime(r.submitted_at),
  },
  {
    header: 'คำตอบรายข้อ',
    width: 60,
    group: 'answers',
    wrap: true,
    value: (r) => r.answers,
  },
];

const isPicked = (
  group: ExportColumnGroup | 'answers' | null,
  options: ExportOptions,
) =>
  group === null ||
  (group === 'answers'
    ? options.includeAnswers
    : options.columns.includes(group));

function toSheet<T>(
  name: string,
  title: string,
  defs: ColumnDef<T>[],
  rows: T[],
  options: ExportOptions,
): SheetModel {
  const columns = defs.filter((column) => isPicked(column.group, options));
  return {
    name,
    title,
    columns: columns.map(
      ({ header, width, align, text, wrap, decimal }): SheetColumn => ({
        header,
        width,
        align,
        text,
        wrap,
        decimal,
      }),
    ),
    rows: rows.map((row) => ({
      cells: columns.map((column) => column.value(row)),
      tones: columns.map((column) => column.tone?.(row) ?? null),
    })),
  };
}

// --- PDF: รวมคอลัมน์ที่เกี่ยวกันไว้ช่องเดียว (บรรทัดหลัก + บรรทัดรอง) ให้พอดีกระดาษ A4 ---

interface PdfColumnDef<T> extends PdfColumn {
  group: ExportColumnGroup | null;
  value: (row: T, index: number) => PdfCell;
}

const joined = (...parts: (string | null | undefined)[]) =>
  parts.filter(Boolean).join(' ');

const summaryPdfColumns = (
  options: ExportOptions,
): PdfColumnDef<SummaryRow>[] => [
  {
    header: 'ที่',
    weight: 5,
    align: 'center',
    group: null,
    value: (_, index) => ({ text: String(index + 1) }),
  },
  {
    header: 'ผู้ถูกประเมิน',
    weight: 20,
    group: null,
    value: ({ item }) => ({
      text: item.target.name,
      sub: options.columns.includes('target')
        ? joined(targetTypeLabel(item.target.type), item.target.code)
        : undefined,
    }),
  },
  {
    header: 'รายวิชา',
    weight: 21,
    group: 'course',
    value: ({ item, term }) => ({
      text: joined(
        item.assignment.course.course_code,
        item.assignment.course.name,
      ),
      sub: term ?? undefined,
    }),
  },
  {
    header: 'งานประเมิน',
    weight: 23,
    group: 'assignment',
    value: ({ item }) => ({
      text: item.assignment.title,
      sub: typeLabel(item.assignment.evaluation_type),
    }),
  },
  {
    header: 'คะแนน',
    weight: 11,
    align: 'center',
    group: 'score',
    value: ({ item }) => ({
      text: rawScoreText(item.result?.final_score, item.result?.max_score),
    }),
  },
  {
    header: 'ร้อยละ',
    weight: 8,
    align: 'center',
    group: 'score',
    value: ({ item }) => ({
      text: percentText(item.result?.score_percent),
      bold: true,
    }),
  },
  {
    header: 'ผลลัพธ์',
    weight: 13,
    align: 'center',
    group: 'result',
    value: ({ item }) => {
      const [text, tone] = RESULT_STATE[resultStateOf(item)];
      return { text, tone };
    },
  },
  {
    header: 'ผู้ประเมินที่ส่งแล้ว',
    weight: 14,
    align: 'center',
    group: 'progress',
    value: ({ item }) => ({
      text: `${submittedOf(item)}/${item.evaluators.length}`,
      sub: thaiDate(item.result?.calculated_at ?? null) || undefined,
    }),
  },
];

const evaluatorPdfColumns = (
  options: ExportOptions,
): PdfColumnDef<ScoreExportRowModel>[] => [
  {
    header: 'ที่',
    weight: 5,
    align: 'center',
    group: null,
    value: (_, index) => ({ text: String(index + 1) }),
  },
  {
    header: 'ผู้ถูกประเมิน',
    weight: 19,
    group: null,
    value: (r) => ({
      text: r.target_name,
      sub: options.columns.includes('target')
        ? targetTypeLabel(r.target_type)
        : undefined,
    }),
  },
  {
    header: 'รายวิชา',
    weight: 19,
    group: 'course',
    value: (r) => ({
      text: joined(r.course_code, r.course_name),
      sub: r.term ?? undefined,
    }),
  },
  {
    header: 'งานประเมิน',
    weight: 20,
    group: 'assignment',
    value: (r) => ({ text: r.title, sub: typeLabel(r.evaluation_type) }),
  },
  {
    header: 'ผู้ประเมิน',
    weight: 18,
    group: null,
    value: (r) => ({ text: r.evaluator_name }),
  },
  {
    header: 'คะแนน',
    weight: 10,
    align: 'center',
    group: 'score',
    value: (r) => ({ text: rawScoreText(r.score?.raw, r.score?.max) }),
  },
  {
    header: 'ร้อยละ',
    weight: 8,
    align: 'center',
    group: 'score',
    value: (r) => ({ text: percentText(r.score?.percent), bold: true }),
  },
  {
    header: 'สถานะ',
    weight: 9,
    align: 'center',
    group: 'result',
    value: (r) =>
      r.status === 'submitted'
        ? { text: 'ส่งแล้ว', tone: 'success' }
        : { text: 'ยังไม่ส่ง', tone: 'warning' },
  },
  {
    header: 'ส่งเมื่อ',
    weight: 13,
    align: 'center',
    group: 'progress',
    value: (r) => ({
      text: thaiDate(r.submitted_at),
      sub: r.submitted_at ? `${thaiTime(r.submitted_at)} น.` : undefined,
    }),
  },
];

function toPdfTable<T>(
  title: string,
  defs: PdfColumnDef<T>[],
  rows: T[],
  options: ExportOptions,
  noteOf?: (row: T) => string | undefined,
) {
  const columns = defs.filter((column) => isPicked(column.group, options));
  return {
    title,
    columns: columns.map(({ header, weight, align }) => ({
      header,
      weight,
      align,
    })),
    rows: rows.map((row, index): PdfRow => ({
      cells: columns.map((column) => column.value(row, index)),
      note: noteOf?.(row),
    })),
  };
}

/** ตัวกรองที่ใช้ เป็นข้อความบนหัวเอกสาร — ชื่อวิชา/คณะอ่านจากแถวที่ผ่านตัวกรอง */
function scopeInfo(
  filters: ViewScoreSummaryQueryDto,
  first: ViewScoreItemModel | undefined,
): [string, string][] {
  const course = first?.assignment.course;
  return [
    [
      'รายวิชา',
      filters.course_id
        ? joined(course?.course_code, course?.name) || '-'
        : 'ทุกรายวิชา',
    ],
    ['คณะ', filters.faculty_id ? (course?.faculty.name ?? '-') : 'ทุกคณะ'],
    [
      'รูปแบบการประเมิน',
      filters.evaluation_type
        ? typeLabel(filters.evaluation_type)
        : 'ทุกรูปแบบ',
    ],
    [
      'ประเภทผู้ถูกประเมิน',
      filters.target_type ? targetTypeLabel(filters.target_type) : 'ทุกประเภท',
    ],
    [
      'ผลลัพธ์',
      filters.result_state
        ? RESULT_STATE[filters.result_state][0]
        : 'ทุกผลลัพธ์',
    ],
    ...(filters.search?.trim()
      ? [['คำค้นหา', filters.search.trim()] as [string, string]]
      : []),
  ];
}

/**
 * เอกสารผลการประเมิน — หน้า score/view-scores/export
 * "สรุปผล" หนึ่งแถวต่อผู้ถูกประเมิน, "รายผู้ประเมิน" หนึ่งแถวต่อผู้ประเมิน (คำตอบรายข้อถ้าเลือก)
 * เฉพาะส่วนและกลุ่มคอลัมน์ที่ผู้ใช้เลือกไว้
 */
export function toScoreDocument(input: {
  items: SummaryRow[];
  evaluatorRows: ScoreExportRowModel[];
  summary: ViewScoreSummaryModel;
  filters: ViewScoreSummaryQueryDto;
  exportedAt: Date;
  exportedBy: string;
  options: ExportOptions;
}): ExportDocument {
  const { items, evaluatorRows, summary, options } = input;
  const withSummary = options.sheets.includes('summary');
  const withEvaluators = options.sheets.includes('evaluators');
  return {
    title: 'รายงานผลการประเมิน',
    subtitle:
      withSummary && withEvaluators
        ? 'สรุปผลรายผู้ถูกประเมินและรายละเอียดรายผู้ประเมิน'
        : withSummary
          ? 'สรุปผลรายผู้ถูกประเมิน'
          : 'รายละเอียดรายผู้ประเมิน',
    info: scopeInfo(input.filters, items[0]?.item),
    stats: [
      ['ผลลัพธ์ทั้งหมด', `${numberText(summary.total)} รายการ`],
      [
        'คะแนนเฉลี่ย',
        summary.average == null ? '-' : `${summary.average.toFixed(1)}%`,
      ],
      [
        'อัตราผ่านเกณฑ์',
        summary.pass_rate == null ? '-' : `${summary.pass_rate}%`,
      ],
      ['รอผล', `${numberText(summary.pending)} รายการ`],
      ['ผู้ประเมินส่งแล้ว', `${summary.completion}%`],
    ],
    sheets: [
      ...(withSummary
        ? [
            toSheet(
              'สรุปผล',
              'รายงานผลการประเมิน',
              SUMMARY_COLUMNS,
              items,
              options,
            ),
          ]
        : []),
      ...(withEvaluators
        ? [
            toSheet(
              'รายผู้ประเมิน',
              'รายงานผลการประเมินรายผู้ประเมิน',
              EVALUATOR_COLUMNS,
              evaluatorRows,
              options,
            ),
          ]
        : []),
    ],
    tables: [
      ...(withSummary
        ? [
            toPdfTable(
              'สรุปผลรายผู้ถูกประเมิน',
              summaryPdfColumns(options),
              items,
              options,
            ),
          ]
        : []),
      ...(withEvaluators
        ? [
            toPdfTable(
              'รายละเอียดรายผู้ประเมิน',
              evaluatorPdfColumns(options),
              evaluatorRows,
              options,
              (row) => (options.includeAnswers && row.answers) || undefined,
            ),
          ]
        : []),
    ],
    exportedAt: input.exportedAt,
    exportedBy: input.exportedBy,
  };
}
