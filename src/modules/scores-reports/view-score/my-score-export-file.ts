import { htmlToText } from '../../../common/html.util';
import {
  ReportAnswerModel,
  ReportAssignmentModel,
  ReportFieldModel,
  ReportMatchModel,
  ReportResultModel,
  ReportTargetModel,
} from './entity/score-report.model';
import {
  Cell,
  ExportDocument,
  numberText,
  PdfCell,
  PdfColumn,
  PdfTable,
  percentText,
  rawScoreText,
  SheetColumn,
  SheetModel,
  thaiDate,
  thaiDateTime,
  thaiTime,
  Tone,
} from './export/export-document';
import { RESULT_STATE_LABEL, typeLabel } from './view-score-export-file';

/** ส่วนของรายงานส่วนบุคคลที่เลือกได้ */
export const MY_EXPORT_SECTIONS = ['results', 'rounds', 'evaluators'] as const;
export type MyExportSection = (typeof MY_EXPORT_SECTIONS)[number];
/** ค่า target ของ "ตัวฉัน" (ไม่รวมทีม) */
export const MY_EXPORT_SELF = 'self';

export interface MyExportFilters {
  search?: string;
  course_id?: string;
  evaluation_type?: string;
  result_state?: string;
  target?: string;
}

/** ผลหนึ่งรายการของผู้ใช้: งาน + ผู้รับการประเมิน (ตัวเองหรือทีม) */
interface MyResult {
  assignment: ReportAssignmentModel;
  target: ReportTargetModel;
  result: ReportResultModel | undefined;
  matches: ReportMatchModel[];
}

/** คอลัมน์ที่ใช้ร่วมกันของ Excel — ค่าและสีมาจากแถวเดียวกัน */
interface SheetDef<T> extends SheetColumn {
  value: (row: T) => Cell;
  tone?: (row: T) => Tone | null;
}
interface PdfDef<T> extends PdfColumn {
  value: (row: T, index: number) => PdfCell;
}

const isTeam = (target: ReportTargetModel) =>
  target.target_type.toLowerCase() === 'group';
const targetLabel = (target: ReportTargetModel) =>
  isTeam(target) ? `ทีม ${target.name}` : 'ตัวฉัน';
const submittedAt = (match: ReportMatchModel) =>
  match.task.latest_response?.submitted_at ?? null;
const submittedOf = (row: MyResult) => row.matches.filter(submittedAt).length;
const courseText = ({ assignment }: MyResult) =>
  `${assignment.course.course_code} ${assignment.course.name}`;
const termText = ({ assignment }: MyResult) =>
  assignment.term
    ? `${assignment.term.academic_year} / ${assignment.term.semester}`
    : '';
const typeText = ({ assignment }: MyResult) =>
  typeLabel(assignment.evaluation_type.toLowerCase());
const signed = (value: number) =>
  `${value > 0 ? '+' : ''}${(Math.round(value * 10) / 10).toFixed(1)}`;

/** สถานะเดียวกับตัวกรอง "ผลลัพธ์" ของหน้า score/my-scores */
function stateOf(row: MyResult): string {
  if (row.result?.is_passed === true) return 'PASSED';
  if (row.result?.is_passed === false) return 'FAILED';
  const submitted = submittedOf(row);
  if (submitted > 0 && submitted === row.matches.length) return 'COMPLETED';
  return submitted > 0 ? 'PARTIAL' : 'PENDING';
}

/** ข้อความผลลัพธ์ เหมือนการ์ดของหน้า score/my-scores */
function outcomeOf({ assignment, result }: MyResult): [string, Tone] {
  if (result?.is_passed === true) return ['ผ่านเกณฑ์', 'success'];
  if (result?.is_passed === false) return ['ไม่ผ่านเกณฑ์', 'danger'];
  if (assignment.results_released_at == null)
    return ['ยังไม่ประกาศผล', 'warning'];
  return result?.score_percent == null
    ? ['รอผล', 'warning']
    : ['มีคะแนนแล้ว', 'info'];
}

function answerText(
  field: ReportFieldModel,
  value: ReportAnswerModel['value'] | undefined,
): string {
  if (value == null || value === '') return 'ไม่ได้ตอบ';
  const label = (id: string) =>
    field.options?.find((option) => option.id === id)?.label ?? id;
  if (Array.isArray(value))
    return value.length ? value.map(label).join(', ') : 'ไม่ได้เลือก';
  if (typeof value === 'boolean') return value ? 'ใช่' : 'ไม่ใช่';
  if (field.type === 'CHOICE') return label(String(value));
  return htmlToText(String(value)).trim();
}

/** คำตอบรายข้อ — งานที่ยังไม่ประกาศผลไม่มีคำตอบส่งมา จึงเป็นค่าว่าง */
function answersOf(
  { assignment }: MyResult,
  match: ReportMatchModel,
): string | undefined {
  const response = match.task.latest_response;
  if (!response || assignment.results_released_at == null) return undefined;
  const valueOf = new Map(response.answers.map((a) => [a.field_id, a.value]));
  return (
    assignment.fields
      .map(
        (field) =>
          `${field.label}: ${answerText(field, valueOf.get(field.id))}`,
      )
      .join('\n') || undefined
  );
}

function toSheet<T>(
  name: string,
  title: string,
  defs: SheetDef<T>[],
  rows: T[],
): SheetModel {
  return {
    name,
    title,
    columns: defs.map(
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
      cells: defs.map((column) => column.value(row)),
      tones: defs.map((column) => column.tone?.(row) ?? null),
    })),
  };
}

function toTable<T>(
  title: string,
  defs: PdfDef<T>[],
  rows: T[],
  noteOf?: (row: T) => string | undefined,
): PdfTable {
  return {
    title,
    columns: defs.map(({ header, weight, align }) => ({
      header,
      weight,
      align,
    })),
    rows: rows.map((row, index) => ({
      cells: defs.map((column) => column.value(row, index)),
      note: noteOf?.(row),
    })),
  };
}

// --- ผลการประเมิน ------------------------------------------------------------

const RESULT_SHEET: SheetDef<MyResult>[] = [
  {
    header: 'งานประเมิน',
    width: 36,
    wrap: true,
    value: (r) => r.assignment.title,
  },
  { header: 'รูปแบบ', width: 18, value: typeText },
  {
    header: 'รหัสวิชา',
    width: 12,
    text: true,
    value: (r) => r.assignment.course.course_code,
  },
  {
    header: 'วิชา',
    width: 30,
    wrap: true,
    value: (r) => r.assignment.course.name,
  },
  { header: 'ภาคเรียน', width: 18, value: termText },
  {
    header: 'ผู้รับการประเมิน',
    width: 24,
    value: (r) => targetLabel(r.target),
  },
  {
    header: 'คะแนนที่ได้',
    width: 12,
    align: 'center',
    value: (r) => r.result?.final_score ?? '',
  },
  {
    header: 'คะแนนเต็ม',
    width: 12,
    align: 'center',
    value: (r) => r.result?.max_score ?? '',
  },
  {
    header: 'คะแนน (%)',
    width: 12,
    align: 'center',
    decimal: true,
    value: (r) => r.result?.score_percent ?? '',
  },
  {
    header: 'เกณฑ์ผ่าน (%)',
    width: 14,
    align: 'center',
    value: (r) => r.assignment.pass_threshold ?? '',
  },
  {
    header: 'ผลลัพธ์',
    width: 17,
    align: 'center',
    value: (r) => outcomeOf(r)[0],
    tone: (r) => outcomeOf(r)[1],
  },
  {
    header: 'ผู้ประเมินส่งแล้ว',
    width: 16,
    align: 'center',
    text: true,
    value: (r) => `${submittedOf(r)}/${r.matches.length}`,
  },
  {
    header: 'ครบกำหนด',
    width: 20,
    align: 'center',
    value: (r) => thaiDateTime(r.assignment.due_at),
  },
];

const resultTable = (withTarget: boolean): PdfDef<MyResult>[] => [
  {
    header: 'ที่',
    weight: 5,
    align: 'center',
    value: (_, index) => ({ text: String(index + 1) }),
  },
  {
    header: 'งานประเมิน',
    weight: 25,
    value: (r) => ({
      text: r.assignment.title,
      sub: `${typeText(r)}\nครบกำหนด ${thaiDate(r.assignment.due_at)}`,
    }),
  },
  {
    header: 'รายวิชา',
    weight: 23,
    value: (r) => ({ text: courseText(r), sub: termText(r) || undefined }),
  },
  ...(withTarget
    ? [
        {
          header: 'ผู้รับการประเมิน',
          weight: 15,
          value: (r: MyResult) => ({ text: targetLabel(r.target) }),
        },
      ]
    : []),
  {
    header: 'คะแนน',
    weight: 11,
    align: 'center',
    value: (r) => ({
      text: rawScoreText(r.result?.final_score, r.result?.max_score),
    }),
  },
  {
    header: 'ร้อยละ',
    weight: 10,
    align: 'center',
    value: (r) => ({
      text: percentText(r.result?.score_percent),
      sub:
        r.assignment.pass_threshold == null
          ? undefined
          : `เกณฑ์ ${numberText(r.assignment.pass_threshold)}`,
      bold: true,
    }),
  },
  {
    header: 'ผลลัพธ์',
    weight: 17,
    align: 'center',
    value: (r) => {
      const [text, tone] = outcomeOf(r);
      return {
        text,
        tone,
        sub: `ส่งแล้ว ${submittedOf(r)}/${r.matches.length}`,
      };
    },
  },
];

// --- ความคืบหน้ารายครั้ง -------------------------------------------------------

interface MyRound {
  row: MyResult;
  roundNo: number;
  /** ต่างจากครั้งก่อนที่มีคะแนน (จุดเปอร์เซ็นต์) */
  change: number | null;
}
interface MySeries {
  title: string;
  rounds: MyRound[];
}

/** จัดกลุ่มตามชุดและผู้รับการประเมิน — เทียบกับครั้งก่อนจากผลทั้งหมด ไม่ใช่เฉพาะที่ผ่านตัวกรอง */
function seriesOf(all: MyResult[], shown: Set<MyResult>): MySeries[] {
  const groups = new Map<string, MyResult[]>();
  for (const row of all) {
    const { series } = row.assignment;
    if (!series) continue;
    const key = `${series.id}|${row.target.entity_id}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups.values()].flatMap((rows) => {
    let previous: number | null = null;
    const rounds = rows
      .sort(
        (a, b) => a.assignment.series!.round_no - b.assignment.series!.round_no,
      )
      .map((row): MyRound => {
        const percent = row.result?.score_percent ?? null;
        const change =
          percent != null && previous != null ? percent - previous : null;
        previous = percent ?? previous;
        return { row, roundNo: row.assignment.series!.round_no, change };
      })
      .filter(({ row }) => shown.has(row));
    if (!rounds.length) return [];
    const { assignment, target } = rows[0];
    return [
      {
        title: isTeam(target)
          ? `${assignment.series!.name} (${targetLabel(target)})`
          : assignment.series!.name,
        rounds,
      },
    ];
  });
}

const changeTone = (change: number | null): Tone | null =>
  !change ? null : change > 0 ? 'success' : 'danger';

const ROUND_SHEET: SheetDef<MyRound>[] = [
  {
    header: 'ชุดการประเมิน',
    width: 34,
    wrap: true,
    value: (r) => r.row.assignment.series!.name,
  },
  {
    header: 'ผู้รับการประเมิน',
    width: 24,
    value: (r) => targetLabel(r.row.target),
  },
  { header: 'ครั้งที่', width: 10, align: 'center', value: (r) => r.roundNo },
  {
    header: 'งานประเมิน',
    width: 36,
    wrap: true,
    value: (r) => r.row.assignment.title,
  },
  {
    header: 'คะแนนที่ได้',
    width: 12,
    align: 'center',
    value: (r) => r.row.result?.final_score ?? '',
  },
  {
    header: 'คะแนนเต็ม',
    width: 12,
    align: 'center',
    value: (r) => r.row.result?.max_score ?? '',
  },
  {
    header: 'คะแนน (%)',
    width: 12,
    align: 'center',
    decimal: true,
    value: (r) => r.row.result?.score_percent ?? '',
  },
  {
    header: 'เทียบครั้งก่อน',
    width: 15,
    align: 'center',
    decimal: true,
    value: (r) => r.change ?? '',
    tone: (r) => changeTone(r.change),
  },
  {
    header: 'ผลลัพธ์',
    width: 17,
    align: 'center',
    value: (r) => outcomeOf(r.row)[0],
    tone: (r) => outcomeOf(r.row)[1],
  },
];

const ROUND_TABLE: PdfDef<MyRound>[] = [
  {
    header: 'ครั้งที่',
    weight: 9,
    align: 'center',
    value: (r) => ({ text: String(r.roundNo) }),
  },
  {
    header: 'งานประเมิน',
    weight: 38,
    value: ({ row }) => ({
      text: row.assignment.title,
      sub: `ครบกำหนด ${thaiDate(row.assignment.due_at)}`,
    }),
  },
  {
    header: 'คะแนน',
    weight: 13,
    align: 'center',
    value: ({ row }) => ({
      text: rawScoreText(row.result?.final_score, row.result?.max_score),
    }),
  },
  {
    header: 'ร้อยละ',
    weight: 11,
    align: 'center',
    value: ({ row }) => ({
      text: percentText(row.result?.score_percent),
      bold: true,
    }),
  },
  {
    header: 'เทียบครั้งก่อน',
    weight: 14,
    align: 'center',
    value: ({ change }) => ({
      text: change == null ? '-' : signed(change),
      tone: changeTone(change),
    }),
  },
  {
    header: 'ผลลัพธ์',
    weight: 16,
    align: 'center',
    value: ({ row }) => {
      const [text, tone] = outcomeOf(row);
      return { text, tone };
    },
  },
];

// --- รายผู้ประเมิน --------------------------------------------------------------

interface MyEvaluator {
  row: MyResult;
  match: ReportMatchModel;
  name: string;
  answers?: string;
}

const evaluatorSheet = (withAnswers: boolean): SheetDef<MyEvaluator>[] => [
  {
    header: 'งานประเมิน',
    width: 36,
    wrap: true,
    value: (r) => r.row.assignment.title,
  },
  {
    header: 'ผู้รับการประเมิน',
    width: 24,
    value: (r) => targetLabel(r.row.target),
  },
  { header: 'ผู้ประเมิน', width: 28, value: (r) => r.name },
  {
    header: 'สถานะ',
    width: 12,
    align: 'center',
    value: (r) => (submittedAt(r.match) ? 'ส่งแล้ว' : 'ยังไม่ส่ง'),
    tone: (r) => (submittedAt(r.match) ? 'success' : 'warning'),
  },
  {
    header: 'คะแนนที่ได้',
    width: 12,
    align: 'center',
    value: (r) => r.match.task.latest_response?.total_score ?? '',
  },
  {
    header: 'คะแนนเต็ม',
    width: 12,
    align: 'center',
    value: (r) => r.match.task.latest_response?.max_score ?? '',
  },
  {
    header: 'คะแนน (%)',
    width: 12,
    align: 'center',
    decimal: true,
    value: (r) => r.match.task.latest_response?.score_percent ?? '',
  },
  {
    header: 'ส่งเมื่อ',
    width: 20,
    align: 'center',
    value: (r) => thaiDateTime(submittedAt(r.match)),
  },
  ...(withAnswers
    ? [
        {
          header: 'คำตอบรายข้อ',
          width: 60,
          wrap: true,
          value: (r: MyEvaluator) => r.answers ?? '',
        },
      ]
    : []),
];

const evaluatorTable = (withTarget: boolean): PdfDef<MyEvaluator>[] => [
  {
    header: 'ที่',
    weight: 5,
    align: 'center',
    value: (_, index) => ({ text: String(index + 1) }),
  },
  {
    header: 'งานประเมิน',
    weight: 30,
    value: ({ row }) => ({
      text: row.assignment.title,
      sub: withTarget
        ? `${typeText(row)}, ${targetLabel(row.target)}`
        : typeText(row),
    }),
  },
  { header: 'ผู้ประเมิน', weight: 23, value: (r) => ({ text: r.name }) },
  {
    header: 'คะแนน',
    weight: 11,
    align: 'center',
    value: ({ match }) => ({
      text: rawScoreText(
        match.task.latest_response?.total_score,
        match.task.latest_response?.max_score,
      ),
    }),
  },
  {
    header: 'ร้อยละ',
    weight: 9,
    align: 'center',
    value: ({ match }) => ({
      text: percentText(match.task.latest_response?.score_percent),
      bold: true,
    }),
  },
  {
    header: 'สถานะ',
    weight: 14,
    align: 'center',
    value: ({ match }) => {
      const at = submittedAt(match);
      return at
        ? {
            text: 'ส่งแล้ว',
            tone: 'success',
            sub: `${thaiDate(at)} ${thaiTime(at)}`,
          }
        : { text: 'ยังไม่ส่ง', tone: 'warning' };
    },
  },
];

/**
 * รายงานผลการประเมินส่วนบุคคล — หน้า score/my-scores/export
 * assignments ต้องเป็นผลที่ผ่านกฎของ /view-score/my แล้ว (เฉพาะของตัวเองและทีม,
 * งานที่ยังไม่ประกาศผลไม่มีคะแนน/คำตอบ, งานไม่เปิดเผยตัวตนไม่มีชื่อผู้ประเมิน)
 */
export function toMyScoreDocument(input: {
  assignments: ReportAssignmentModel[];
  profile: { name: string; code: string | null };
  filters: MyExportFilters;
  sections: MyExportSection[];
  includeAnswers: boolean;
  exportedAt: Date;
  /** จำนวนผลสูงสุดในตาราง (ตัวอย่าง) — ตัวเลขสรุปคิดจากทุกรายการ */
  limit?: number;
}): { document: ExportDocument; total: number; shown: number } {
  const { filters, profile } = input;
  const all: MyResult[] = input.assignments.flatMap((assignment) =>
    assignment.targets.map((target) => ({
      assignment,
      target,
      result: assignment.results.find(
        (r) => r.assignment_target_id === target.id,
      ),
      matches: assignment.matches.filter(
        (m) => m.assignment_target_id === target.id,
      ),
    })),
  );
  const search = filters.search?.trim().toLocaleLowerCase('th');
  const chosen = all
    .filter((row) => {
      const { assignment, target } = row;
      return (
        (!search ||
          `${assignment.title} ${courseText(row)}`
            .toLocaleLowerCase('th')
            .includes(search)) &&
        (!filters.course_id || assignment.course.id === filters.course_id) &&
        (!filters.evaluation_type ||
          assignment.evaluation_type.toLowerCase() ===
            filters.evaluation_type) &&
        (!filters.target ||
          (filters.target === MY_EXPORT_SELF
            ? !isTeam(target)
            : isTeam(target) && target.entity_id === filters.target)) &&
        (!filters.result_state || stateOf(row) === filters.result_state)
      );
    })
    .sort(
      (a, b) => b.assignment.due_at.getTime() - a.assignment.due_at.getTime(),
    );
  const rows = chosen.slice(0, input.limit);
  const withTarget = filters.target !== MY_EXPORT_SELF;
  const has = (section: MyExportSection) => input.sections.includes(section);

  const series = has('rounds') ? seriesOf(all, new Set(rows)) : [];
  const evaluators = has('evaluators')
    ? rows.flatMap((row) =>
        row.matches.map((match, index): MyEvaluator => ({
          row,
          match,
          name:
            row.assignment.is_anonymous || !match.evaluator.user.name
              ? `ผู้ประเมินคนที่ ${index + 1}`
              : match.evaluator.user.name,
          answers: input.includeAnswers ? answersOf(row, match) : undefined,
        })),
      )
    : [];

  const scores = chosen.flatMap(({ result }) =>
    result?.score_percent == null ? [] : [result.score_percent],
  );
  const judged = chosen.filter(({ result }) => result?.is_passed != null);
  const matchCount = chosen.reduce((sum, row) => sum + row.matches.length, 0);
  const submitted = chosen.reduce((sum, row) => sum + submittedOf(row), 0);
  const course = input.assignments.find(
    (a) => a.course.id === filters.course_id,
  )?.course;
  const team = all.find(
    ({ target }) => isTeam(target) && target.entity_id === filters.target,
  );

  const title = 'รายงานผลการประเมินรายบุคคล';
  const document: ExportDocument = {
    title,
    subtitle: [profile.name, profile.code].filter(Boolean).join(' '),
    info: [
      [
        'รายวิชา',
        filters.course_id
          ? course
            ? `${course.course_code} ${course.name}`
            : '-'
          : 'ทุกรายวิชา',
      ],
      [
        'ผู้รับการประเมิน',
        !filters.target
          ? 'ตัวฉันและทีม'
          : filters.target === MY_EXPORT_SELF
            ? 'ตัวฉัน'
            : team
              ? targetLabel(team.target)
              : '-',
      ],
      ...(filters.evaluation_type
        ? [
            ['รูปแบบการประเมิน', typeLabel(filters.evaluation_type)] as [
              string,
              string,
            ],
          ]
        : []),
      ...(filters.result_state
        ? [
            ['ผลลัพธ์', RESULT_STATE_LABEL[filters.result_state]] as [
              string,
              string,
            ],
          ]
        : []),
      ...(search
        ? [['คำค้นหา', filters.search!.trim()] as [string, string]]
        : []),
    ],
    stats: [
      ['งานประเมิน', `${numberText(chosen.length)} รายการ`],
      [
        'คะแนนเฉลี่ย',
        scores.length
          ? `${(scores.reduce((sum, v) => sum + v, 0) / scores.length).toFixed(1)}%`
          : '-',
      ],
      [
        'ผ่านเกณฑ์',
        judged.length
          ? `${judged.filter(({ result }) => result?.is_passed).length}/${judged.length}`
          : '-',
      ],
      [
        'ผู้ประเมินส่งแล้ว',
        matchCount ? `${Math.round((submitted / matchCount) * 100)}%` : '-',
      ],
      [
        'ยังไม่ประกาศผล',
        `${chosen.filter(({ assignment }) => assignment.results_released_at == null).length} รายการ`,
      ],
    ],
    sheets: [
      ...(has('results')
        ? [toSheet('ผลการประเมิน', title, RESULT_SHEET, rows)]
        : []),
      ...(has('rounds')
        ? [
            toSheet(
              'รายครั้ง',
              'ความคืบหน้ารายครั้ง',
              ROUND_SHEET,
              series.flatMap(({ rounds }) => rounds),
            ),
          ]
        : []),
      ...(has('evaluators')
        ? [
            toSheet(
              'รายผู้ประเมิน',
              'รายละเอียดรายผู้ประเมิน',
              evaluatorSheet(input.includeAnswers),
              evaluators,
            ),
          ]
        : []),
    ],
    tables: [
      ...(has('results')
        ? [toTable('ผลการประเมิน', resultTable(withTarget), rows)]
        : []),
      ...series.map(({ title: name, rounds }) =>
        toTable(`ความคืบหน้ารายครั้ง ${name}`, ROUND_TABLE, rounds),
      ),
      // เลือกเฉพาะส่วนนี้แต่ไม่มีชุด — แสดงตารางว่างแทนหน้าว่าง
      ...(has('rounds') && !series.length && input.sections.length === 1
        ? [toTable<MyRound>('ความคืบหน้ารายครั้ง', ROUND_TABLE, [])]
        : []),
      ...(has('evaluators')
        ? [
            toTable(
              'รายละเอียดรายผู้ประเมิน',
              evaluatorTable(withTarget),
              evaluators,
              (r) => r.answers,
            ),
          ]
        : []),
    ],
    signers: ['ผู้รับการประเมิน', 'อาจารย์ที่ปรึกษา'],
    exportedAt: input.exportedAt,
    exportedBy: profile.name,
  };
  return { document, total: chosen.length, shown: rows.length };
}
