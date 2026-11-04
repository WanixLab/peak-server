import { Prisma } from '@prisma/client';
import {
  CriterionScore,
  isPassed,
  round2,
  totalOf,
  weightedScoreOf,
} from '../../../evaluation/evaluation/scoring/score-formula';
import {
  MyScoreCriterionScoreModel,
  MyScoreRubricModel,
  MyScoreValueModel,
} from '../entity/my-score.model';
import { MyTargetRow } from '../select/my-score.select';

type Decimal = Prisma.Decimal;
const Decimal = Prisma.Decimal;

type RubricRow = MyTargetRow['assignments']['form_versions']['rubrics'][number];
type CriterionRow = RubricRow['rubric_criteria'][number];
type CriterionRubric = CriterionRow['rubrics'];
type MatchRow = MyTargetRow['assignment_matches'][number];
type ResponseRow = NonNullable<
  MatchRow['evaluation_tasks']
>['evaluation_responses'][number];
type ValueRow = ResponseRow['evaluation_response_values'][number];
type StoredScoreRow = ResponseRow['evaluation_response_scores'][number];

const NUMERIC_TEXT = /^-?\d+(\.\d+)?$/;
const num = (value: Decimal) => Number(value);
const numOrNull = (value: Decimal | null) =>
  value == null ? null : Number(value);

/**
 * คะแนนตาม rubric ของฟอร์ม (form-management) — ทำตามกติกาของ
 * EvaluationScoringService (evaluation/evaluation/scoring) ทุกขั้น:
 *  - เกณฑ์ของผู้ประเมิน = assignment_evaluator_criteria (อาจมาจาก rubric อื่น)
 *    ว่าง = ทุกเกณฑ์ของ rubric แรกบนฟอร์ม (เรียงตามวันที่สร้าง)
 *  - สูตร + เกณฑ์ผ่าน = rubric ของเกณฑ์ข้อแรก
 *  - ข้อที่ไม่มีช่องผูกหรือหาคะแนนเต็มไม่ได้ = ข้าม, ข้อที่ไม่ได้ตอบ = 0
 *  - ผลของเป้าหมาย = เฉลี่ยรายเกณฑ์จากคำตอบล่าสุดของผู้ประเมินแต่ละคน
 *    เรียงตาม sort_order แล้วรวมตามสูตรของ rubric ของเกณฑ์ข้อแรก
 * คะแนนที่บันทึกไว้ตอนส่งใช้ได้เลย — คิดใหม่เฉพาะคำตอบเก่าที่ยังไม่มีคะแนน
 * และผลรวมของเป้าหมายที่ยังไม่มี evaluation_results
 */

/** rubric แรกบนฟอร์ม — ใช้กับผู้ประเมินที่ไม่ได้แบ่งเกณฑ์ (มีหรือไม่มีเกณฑ์ก็ได้) */
export function firstRubricOf(row: MyTargetRow): RubricRow | null {
  return row.assignments.form_versions.rubrics[0] ?? null;
}

/** แบบฟอร์มมีคะแนน = มี rubric ที่มีเกณฑ์อย่างน้อย 1 ข้อ (ตรงกับ score-report ของ view-score) */
export function hasScoringOf(row: MyTargetRow): boolean {
  return row.assignments.form_versions.rubrics.some(
    (r) => r.rubric_criteria.length > 0,
  );
}

/** rubric ที่แสดงบนหน้าเว็บ — ตัวแรกที่มีเกณฑ์ */
export function displayRubricOf(row: MyTargetRow): RubricRow | null {
  return (
    row.assignments.form_versions.rubrics.find(
      (r) => r.rubric_criteria.length > 0,
    ) ?? null
  );
}

/** คะแนนเต็มของเกณฑ์: max_score ของช่องที่ผูกไว้ -> score สูงสุดของระดับในเกณฑ์ */
function maxScoreOf(criterion: CriterionRow): Decimal | null {
  const scoring = criterion.form_fields?.form_field_scoring;
  if (scoring?.is_active && scoring.max_score != null) return scoring.max_score;
  const levels = criterion.rubric_levels.map((l) => l.score);
  return levels.length ? Decimal.max(...levels) : null;
}

/** คะแนนดิบจากคำตอบ: score ของตัวเลือกที่เลือก -> value_number -> value_text ที่เป็นตัวเลข */
function rawScoreOf(value: ValueRow): Decimal | null {
  const optionScores = value.evaluation_response_options
    .map((o) => o.form_field_options.score)
    .filter((s): s is Decimal => s != null);
  if (optionScores.length) {
    return optionScores.reduce((acc, s) => acc.plus(s), new Decimal(0));
  }
  if (value.form_field_options?.score != null) {
    return value.form_field_options.score;
  }
  if (value.value_number != null) return value.value_number;
  const text = value.value_text?.trim();
  if (text && NUMERIC_TEXT.test(text)) return new Decimal(text);
  return null;
}

export function toRubricModel(rubric: RubricRow): MyScoreRubricModel {
  return {
    id: rubric.id,
    name: rubric.name,
    formula_type: rubric.formula_type,
    pass_threshold: numOrNull(rubric.pass_threshold),
    criteria: rubric.rubric_criteria.map((c) => ({
      id: c.id,
      label: c.label,
      weight: num(c.weight),
      max_score: numOrNull(maxScoreOf(c)),
    })),
  };
}

const toCriterionModel = (
  criteriaId: string,
  item: CriterionScore,
): MyScoreCriterionScoreModel => ({
  criteria_id: criteriaId,
  raw: num(round2(item.raw)),
  max: num(round2(item.max)),
  weight: num(item.weight),
  weighted: numOrNull(round2(weightedScoreOf(item))),
});

/**
 * คะแนนรวมตามสูตรของ rubric — เหมือนที่บันทึกลง evaluation_responses / evaluation_results
 * (คะแนนเต็ม 0 = มีคะแนนรวมแต่ไม่มีร้อยละ และไม่ตัดสินผ่าน/ไม่ผ่าน)
 */
function totalSummaryOf(
  rubric: CriterionRubric | undefined,
  items: CriterionScore[],
) {
  const total = rubric ? totalOf(rubric.formula_type, items) : null;
  if (!rubric || !total) return null;
  return {
    raw: num(round2(total.total)),
    max: num(round2(total.max)),
    percent: numOrNull(round2(total.percent)),
    is_passed: isPassed(total.percent, rubric.pass_threshold),
  };
}

/** คะแนนรายเกณฑ์ของผู้ประเมิน 1 คน พร้อมลำดับและ rubric ของเกณฑ์ — ใช้รวมผลของเป้าหมาย */
export interface EvaluatorCriterionScores {
  items: {
    id: string;
    sortOrder: number;
    rubric: CriterionRubric;
    item: CriterionScore;
  }[];
}

/** เกณฑ์ที่ผู้ประเมินคนนี้ต้องให้คะแนน (EvaluationScoringService.criteriaOfTask) */
function criteriaOfMatch(
  match: MatchRow,
  firstRubric: RubricRow | null,
): CriterionRow[] {
  const own = match.assignment_evaluators.assignment_evaluator_criteria.map(
    (c) => c.rubric_criteria,
  );
  return own.length ? own : (firstRubric?.rubric_criteria ?? []);
}

const storedItem = (s: StoredScoreRow) => ({
  id: s.rubric_criteria_id as string,
  sortOrder: s.rubric_criteria?.sort_order ?? 0,
  rubric: s.rubric_criteria?.rubrics as CriterionRubric,
  item: {
    raw: s.raw_score,
    max: s.max_score,
    weight: s.weight ?? new Decimal(0),
  },
});

/**
 * คะแนนของผู้ประเมิน 1 คน — ใช้คะแนนที่บันทึกไว้ตอนส่ง
 * ถ้ายังไม่มี (คำตอบเก่า) คิดจากคำตอบดิบด้วยกติกาเดียวกับ scoreResponse
 * คะแนนเต็ม 0 (คิดร้อยละไม่ได้) = ไม่มีคะแนนให้แสดง
 */
export function evaluatorScoreOf(
  firstRubric: RubricRow | null,
  match: MatchRow,
  response: ResponseRow,
): { score: MyScoreValueModel | null; scores: EvaluatorCriterionScores } {
  const stored = response.evaluation_response_scores;
  if (stored.length > 0 || response.total_score != null) {
    const items = stored.map(storedItem);
    const percent = numOrNull(response.score_percent);
    const score =
      response.total_score != null &&
      response.max_score != null &&
      percent != null
        ? {
            raw: num(response.total_score),
            max: num(response.max_score),
            percent,
            is_passed: response.is_passed,
            criteria: items.map((i) => toCriterionModel(i.id, i.item)),
            source: 'stored',
          }
        : null;
    return { score, scores: { items } };
  }

  const criteria = criteriaOfMatch(match, firstRubric);
  const valueOf = new Map(
    response.evaluation_response_values.map((v) => [v.field_id, v]),
  );
  const items = criteria.flatMap((criterion) => {
    const max = maxScoreOf(criterion);
    if (!criterion.field_id || max == null) return [];
    const value = valueOf.get(criterion.field_id);
    const item: CriterionScore = {
      raw: (value && rawScoreOf(value)) ?? new Decimal(0),
      max,
      weight: criterion.weight,
    };
    return [
      {
        id: criterion.id,
        sortOrder: criterion.sort_order,
        rubric: criterion.rubrics,
        item,
      },
    ];
  });
  // สูตรมาจาก rubric ของเกณฑ์ข้อแรก — แม้ข้อนั้นจะถูกข้ามเพราะไม่มีคะแนนเต็ม
  const summary = totalSummaryOf(
    criteria[0]?.rubrics,
    items.map((i) => i.item),
  );
  const score =
    summary && summary.percent != null
      ? {
          ...summary,
          percent: summary.percent,
          criteria: items.map((i) => toCriterionModel(i.id, i.item)),
          source: 'calculated',
        }
      : null;
  return { score, scores: { items } };
}

/**
 * ผลรวมของเป้าหมายที่ยังไม่มี evaluation_results (EvaluationScoringService.recalculateResult)
 * — เฉลี่ยรายเกณฑ์จากผู้ประเมินที่ให้คะแนนข้อนั้น เรียงตาม sort_order
 * แล้วรวมตามสูตรของ rubric ของเกณฑ์ข้อแรก
 */
export function targetScoreOf(
  row: MyTargetRow,
  evaluators: EvaluatorCriterionScores[],
) {
  // sort_order เท่ากัน (เกณฑ์จากคนละ rubric) — ให้ rubric ที่สร้างก่อนมาก่อน ผลจะคงที่ทุกครั้ง
  const rubricRank = new Map(
    row.assignments.form_versions.rubrics.map((r, index) => [r.id, index]),
  );
  const rankOf = (rubric: CriterionRubric | undefined) =>
    (rubric && rubricRank.get(rubric.id)) ?? Number.MAX_SAFE_INTEGER;
  const groups = new Map<string, EvaluatorCriterionScores['items']>();
  for (const { items } of evaluators) {
    for (const entry of items) {
      groups.set(entry.id, [...(groups.get(entry.id) ?? []), entry]);
    }
  }
  const average = (values: Decimal[]) =>
    values.reduce((acc, v) => acc.plus(v), new Decimal(0)).div(values.length);
  const details = [...groups]
    .map(([id, list]) => ({
      id,
      sortOrder: list[0].sortOrder,
      rubric: list[0].rubric,
      item: {
        raw: average(list.map((s) => s.item.raw)),
        max: average(list.map((s) => s.item.max)),
        weight: list[0].item.weight,
      },
    }))
    .sort(
      (a, b) =>
        a.sortOrder - b.sortOrder ||
        rankOf(a.rubric) - rankOf(b.rubric) ||
        a.id.localeCompare(b.id),
    );

  return {
    summary: totalSummaryOf(
      details[0]?.rubric,
      details.map((d) => d.item),
    ),
    criteria: details.map((d) => toCriterionModel(d.id, d.item)),
  };
}

/** คะแนนรายเกณฑ์ของ evaluation_result_details */
export function storedResultCriteria(
  saved: MyTargetRow['evaluation_results'][number],
): MyScoreCriterionScoreModel[] {
  return [...saved.evaluation_result_details]
    .sort(
      (a, b) =>
        (a.rubric_criteria?.sort_order ?? 0) -
        (b.rubric_criteria?.sort_order ?? 0),
    )
    .map((d) => ({
      criteria_id: d.rubric_criteria_id as string,
      raw: numOrNull(d.score) ?? 0,
      max: numOrNull(d.max_score) ?? 0,
      weight: numOrNull(d.weight) ?? 0,
      weighted: numOrNull(d.weighted_score),
    }));
}
