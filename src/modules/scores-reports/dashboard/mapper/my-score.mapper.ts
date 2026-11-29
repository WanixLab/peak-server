import {
  MyScoreEvaluatorModel,
  MyScoreItemModel,
  MyScoreResultModel,
} from '../entity/my-score.model';
import { MyTargetRow } from '../select/my-score.select';
import {
  EvaluatorCriterionScores,
  displayRubricOf,
  evaluatorScoreOf,
  firstRubricOf,
  hasScoringOf,
  storedResultCriteria,
  targetScoreOf,
  toRubricModel,
} from './rubric-score';

const toNumber = (value: unknown) => (value == null ? null : Number(value));

function periodOf(start: Date, due: Date, now: Date) {
  if (now < start) return 'upcoming';
  if (now > due) return 'closed';
  return 'open';
}

/**
 * ผลรวมของผู้ถูกประเมิน — ใช้ evaluation_results ที่คิดไว้ตอนส่ง ถ้ามี
 * ไม่งั้นคิดแบบเดียวกับ EvaluationScoringService.recalculateResult
 */
function resultOf(
  row: MyTargetRow,
  evaluators: MyScoreEvaluatorModel[],
  scores: EvaluatorCriterionScores[],
): MyScoreResultModel | null {
  const saved = row.evaluation_results[0];
  if (saved) {
    return {
      final_score: toNumber(saved.final_score),
      max_score: toNumber(saved.max_score),
      score_percent: toNumber(saved.score_percent),
      evaluator_count: saved.evaluator_count,
      is_passed: saved.is_passed,
      calculated_at: saved.calculated_at,
      source: 'result',
      criteria: storedResultCriteria(saved),
    };
  }

  const submitted = evaluators.filter((e) => e.submitted_at);
  if (submitted.length === 0) return null;
  const latest = submitted
    .map((e) => e.submitted_at as Date)
    .reduce((a, b) => (a > b ? a : b));
  const { summary, criteria } = targetScoreOf(row, scores);

  return {
    final_score: summary?.raw ?? null,
    max_score: summary?.max ?? null,
    score_percent: summary?.percent ?? null,
    evaluator_count: submitted.length,
    is_passed: summary?.is_passed ?? null,
    calculated_at: latest,
    source: 'responses',
    criteria,
  };
}

/** แปลงผู้ถูกประเมิน 1 แถว → การ์ดผลประเมินฝั่ง client */
export function toMyScoreItem(
  row: MyTargetRow,
  now: Date,
  /** ฝั่งผู้ดูผล (score/view-scores) เห็นคะแนนทันทีโดยไม่ต้องรอประกาศผล — ตรงกับ /view-score/all */
  options: { ignoreRelease?: boolean } = {},
): MyScoreItemModel {
  const assignment = row.assignments;
  // ยังไม่ประกาศผล -> ไม่ส่งคะแนนใด ๆ ให้ผู้ถูกประเมิน (เห็นแค่สถานะว่าใครส่งแล้ว)
  const released =
    options.ignoreRelease || assignment.results_released_at != null;
  const firstRubric = firstRubricOf(row);
  const rubric = displayRubricOf(row);
  const scores: EvaluatorCriterionScores[] = [];
  const evaluators = row.assignment_matches.map((match) => {
    const task = match.evaluation_tasks?.is_active
      ? match.evaluation_tasks
      : null;
    const response = task?.evaluation_responses[0] ?? null;
    const scored = response
      ? evaluatorScoreOf(firstRubric, match, response)
      : null;
    if (scored) scores.push(scored.scores);
    return {
      match_id: match.id,
      name: assignment.is_anonymous
        ? null
        : match.assignment_evaluators.users.name,
      task_status: task?.statuses ?? null,
      submitted_at: response?.submitted_at ?? null,
      score: released ? (scored?.score ?? null) : null,
    };
  });

  return {
    assignment: {
      id: assignment.id,
      title: assignment.title,
      description: assignment.description,
      evaluation_type: assignment.evaluation_type,
      period: periodOf(assignment.start_at, assignment.due_at, now),
      status: assignment.statuses,
      course: assignment.courses,
      start_at: assignment.start_at,
      due_at: assignment.due_at,
      is_anonymous: assignment.is_anonymous,
      can_resubmit: assignment.can_resubmit,
      max_attempts: assignment.max_attempts,
      results_released_at: assignment.results_released_at,
      has_scoring: hasScoringOf(row),
      pass_threshold: rubric ? toNumber(rubric.pass_threshold) : null,
      rubric: rubric && toRubricModel(rubric),
    },
    target: {
      id: row.id,
      entity_id: (row.student_id ?? row.user_id ?? row.group_id) as string,
      type: row.target_type,
    },
    result: released ? resultOf(row, evaluators, scores) : null,
    evaluators,
  };
}
