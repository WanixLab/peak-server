import { SeriesTargetScoreModel } from '../../evaluation/evaluation-series/entity/evaluation-series.model';
import {
  Cell,
  ExportDocument,
  ExportOrientation,
  numberText,
  PdfColumn,
  PdfRow,
  PdfTable,
  percentText,
  rawScoreText,
  SheetColumn,
  SheetRow,
  Tone,
} from './export/export-document';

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

/** จำนวนครั้งสูงสุดต่อตารางใน PDF — เกินนี้ช่องแคบจนคะแนนดิบตกบรรทัด จึงแบ่งเป็นหลายตาราง */
const MAX_ROUNDS_PER_TABLE: Record<ExportOrientation, number> = {
  landscape: 10,
  portrait: 6,
};

/** แบ่งครั้งเป็นช่วงขนาดใกล้เคียงกัน เช่น 12 ครั้ง → 6 + 6 */
function roundParts(roundNos: number[], max: number): number[][] {
  const parts = Math.max(1, Math.ceil(roundNos.length / max));
  const size = Math.ceil(roundNos.length / parts);
  return Array.from({ length: parts }, (_, i) =>
    roundNos.slice(i * size, (i + 1) * size),
  );
}

const targetTypeLabel = (type: string) =>
  type === 'group' ? 'กลุ่ม' : 'รายบุคคล';
const passTone = (passed: boolean | null | undefined): Tone | null =>
  passed == null ? null : passed ? 'success' : 'danger';
const percentOrDash = (value: number | null) =>
  value == null ? '-' : `${value.toFixed(1)}%`;

/**
 * เอกสารคะแนนรายครั้งของชุดเดียว — หน้า score/view-scores/export แท็บ "ชุดการประเมิน"
 * หนึ่งแถวต่อผู้ถูกประเมิน: คะแนนแต่ละครั้ง (เขียว = ผ่าน, แดง = ไม่ผ่าน), คะแนนรวม, ความคืบหน้า
 */
export function toSeriesDocument(input: {
  series: {
    name: string;
    course: string;
    score_method: string;
    total_rounds: number | null;
  };
  targets: SeriesTargetScoreModel[];
  columns: SeriesExportColumn[];
  exportedAt: Date;
  exportedBy: string;
  /** จำนวนแถวสูงสุด (ตัวอย่าง) — ตัวเลขสรุปคิดจากทุกคน */
  limit?: number;
  /** แนวกระดาษของ PDF — กำหนดจำนวนครั้งต่อตาราง */
  orientation?: ExportOrientation;
}): ExportDocument {
  const { series, targets } = input;
  const roundCount = targets.reduce(
    (max, t) => Math.max(max, t.rounds.length),
    series.total_rounds ?? 0,
  );
  const has = (column: SeriesExportColumn) => input.columns.includes(column);
  const roundNos = has('rounds')
    ? Array.from({ length: roundCount }, (_, i) => i)
    : [];
  const shown = targets.slice(0, input.limit);

  const columns: SheetColumn[] = [
    { header: 'ผู้ถูกประเมิน', width: 30 },
    ...(has('target')
      ? ([
          { header: 'ประเภท', width: 12, align: 'center' },
          { header: 'รหัส', width: 14, align: 'center', text: true },
        ] satisfies SheetColumn[])
      : []),
    ...roundNos.map((i): SheetColumn => ({
      header: `ครั้งที่ ${i + 1} (%)`,
      width: 13,
      align: 'center',
      decimal: true,
    })),
    ...(has('total')
      ? ([
          { header: 'คะแนนรวมที่ได้', width: 15, align: 'center' },
          { header: 'คะแนนรวมเต็ม', width: 15, align: 'center' },
          {
            header: 'คะแนนรวม (%)',
            width: 14,
            align: 'center',
            decimal: true,
          },
        ] satisfies SheetColumn[])
      : []),
    ...(has('progress')
      ? ([
          {
            header: 'ประเมินแล้ว (ครั้ง)',
            width: 18,
            align: 'center',
            text: true,
          },
        ] satisfies SheetColumn[])
      : []),
  ];
  const rows = shown.map((t): SheetRow => {
    const cells: [Cell, Tone | null][] = [
      [t.target_name ?? '', null],
      ...(has('target')
        ? ([
            [targetTypeLabel(t.target_type), null],
            [t.target_code ?? '', null],
          ] as [Cell, null][])
        : []),
      ...roundNos.map((i): [Cell, Tone | null] => {
        const round = t.rounds[i];
        return round?.score_percent == null
          ? ['', null]
          : [round.score_percent, passTone(round.is_passed)];
      }),
      ...(has('total')
        ? ([
            [t.total_score ?? '', null],
            [t.total_max_score ?? '', null],
            [t.total_percent ?? '', null],
          ] as [Cell, null][])
        : []),
      ...(has('progress')
        ? [[`${t.graded_rounds}/${t.total_rounds}`, null] as [Cell, null]]
        : []),
    ];
    return {
      cells: cells.map(([value]) => value),
      tones: cells.map(([, tone]) => tone),
    };
  });

  const parts = roundParts(
    roundNos,
    MAX_ROUNDS_PER_TABLE[input.orientation ?? 'landscape'],
  );
  const tables = parts.map((part, partIndex): PdfTable => {
    // คะแนนรวมและความคืบหน้าอยู่ตารางสุดท้าย
    const isLast = partIndex === parts.length - 1;
    const withTotal = isLast && has('total');
    const withProgress = isLast && has('progress');
    const pdfColumns: PdfColumn[] = [
      { header: 'ที่', weight: 6, align: 'center' },
      { header: 'ผู้ถูกประเมิน', weight: 28 },
      ...part.map((i): PdfColumn => ({
        header: `ครั้งที่ ${i + 1} (%)`,
        weight: 11,
        align: 'center',
      })),
      ...(withTotal
        ? [{ header: 'คะแนนรวม (%)', weight: 13, align: 'center' } as PdfColumn]
        : []),
      ...(withProgress
        ? [
            {
              header: 'ประเมินแล้ว (ครั้ง)',
              weight: 12,
              align: 'center',
            } as PdfColumn,
          ]
        : []),
    ];
    const pdfRows = shown.map((t, index): PdfRow => ({
      cells: [
        { text: String(index + 1) },
        {
          text: t.target_name ?? '-',
          sub: has('target')
            ? `${targetTypeLabel(t.target_type)} ${t.target_code ?? ''}`.trim()
            : undefined,
        },
        ...part.map((i) => {
          const round = t.rounds[i];
          return {
            text: percentText(round?.score_percent),
            sub:
              round?.score == null
                ? undefined
                : rawScoreText(round.score, round.max_score),
            tone: passTone(round?.is_passed),
          };
        }),
        ...(withTotal
          ? [
              {
                text: percentText(t.total_percent),
                sub:
                  t.total_score == null
                    ? undefined
                    : rawScoreText(t.total_score, t.total_max_score),
                bold: true,
              },
            ]
          : []),
        ...(withProgress
          ? [{ text: `${t.graded_rounds}/${t.total_rounds}` }]
          : []),
      ],
    }));
    return {
      title:
        parts.length > 1
          ? `คะแนนรายครั้ง ครั้งที่ ${part[0] + 1} ถึง ${part[part.length - 1] + 1}`
          : 'คะแนนรายครั้ง',
      columns: pdfColumns,
      rows: pdfRows,
    };
  });

  const totals = targets.flatMap((t) =>
    t.total_percent == null ? [] : [t.total_percent],
  );
  return {
    title: 'รายงานคะแนนชุดการประเมิน',
    subtitle: series.name,
    info: [
      ['รายวิชา', series.course || '-'],
      [
        'วิธีรวมคะแนน',
        METHOD_LABEL[series.score_method] ?? series.score_method,
      ],
    ],
    stats: [
      ['ผู้ถูกประเมิน', `${numberText(targets.length)} รายการ`],
      ['จำนวนครั้งในชุด', `${roundCount} ครั้ง`],
      [
        'คะแนนรวมเฉลี่ย',
        percentOrDash(
          totals.length
            ? totals.reduce((sum, value) => sum + value, 0) / totals.length
            : null,
        ),
      ],
      [
        'คะแนนรวมสูงสุด',
        percentOrDash(totals.length ? Math.max(...totals) : null),
      ],
      [
        'คะแนนรวมต่ำสุด',
        percentOrDash(totals.length ? Math.min(...totals) : null),
      ],
    ],
    sheets: [
      {
        name: 'คะแนนรายครั้ง',
        title: 'รายงานคะแนนชุดการประเมิน',
        columns,
        rows,
      },
    ],
    tables,
    exportedAt: input.exportedAt,
    exportedBy: input.exportedBy,
  };
}
