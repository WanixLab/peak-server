import {
  EvaluationHistoryFieldScoreModel,
  EvaluationHistoryItemModel,
  EvaluationHistoryScoreModel,
} from '../entity/evaluation-history.model';
import { HistoryTaskRow } from '../select/evaluation-history.select';

type ResponseValue =
  HistoryTaskRow['evaluation_responses'][number]['evaluation_response_values'][number];

/**
 * คะแนนจากคำตอบที่ส่ง (ยังไม่มีการบันทึกคะแนนลง DB) — นับเฉพาะช่องที่เปิดให้คะแนน
 * ช่องตัวเลือก: คะแนนของตัวเลือกที่เลือก เทียบกับตัวเลือกที่คะแนนสูงสุด
 * ช่องตัวเลข: ค่าที่ตอบ เทียบกับ max_score ของช่อง
 */
export function scoreOf(
  values: ResponseValue[],
): EvaluationHistoryScoreModel | null {
  let raw = 0;
  let max = 0;
  for (const value of values) {
    const scoring = value.form_fields.form_field_scoring;
    if (!scoring?.is_active) continue;
    const chosen = value.evaluation_response_options;
    if (chosen.length > 0) {
      const optionScores = value.form_fields.form_field_options.map((o) =>
        Number(o.score ?? 0),
      );
      raw += chosen.reduce(
        (sum, o) => sum + Number(o.form_field_options.score ?? 0),
        0,
      );
      max += optionScores.length ? Math.max(...optionScores) : 0;
    } else if (value.value_number != null) {
      raw += Number(value.value_number);
      max += Number(scoring.max_score ?? 0);
    }
  }
  if (max <= 0) return null;
  return { raw, max, percent: Math.round((raw / max) * 1000) / 10 };
}

/** คะแนนรายข้อ (เฉพาะช่องที่เปิดให้คะแนน) — หลักเดียวกับ scoreOf */
export function fieldScoresOf(
  values: ResponseValue[],
): EvaluationHistoryFieldScoreModel[] {
  return values.flatMap((value) => {
    const score = scoreOf([value]);
    return score
      ? [{ field_id: value.field_id, raw: score.raw, max: score.max }]
      : [];
  });
}

/** คะแนนของคำตอบ 1 ครั้ง: ค่าที่บันทึกไว้ตอนส่ง หรือคิดจากคำตอบถ้าไม่มี */
export function responseScoreOf(
  response: HistoryTaskRow['evaluation_responses'][number],
): EvaluationHistoryScoreModel | null {
  return (
    storedScoreOf(response) ?? scoreOf(response.evaluation_response_values)
  );
}

/** แปลงงานที่ส่งแล้ว → แถวของตารางประวัติ */
export function toEvaluationHistoryItem(
  row: HistoryTaskRow,
  userId: string,
): EvaluationHistoryItemModel {
  const match = row.assignment_matches;
  const assignment = match.evaluation_assignments;
  const target = match.assignment_targets;
  const evaluator = match.assignment_evaluators;
  const response = row.evaluation_responses[0];

  return {
    id: row.id,
    submitted_at: response.submitted_at as Date,
    attempt_no: response.attempt_no,
    assignment_id: match.assignment_id,
    assignment_title: assignment.title,
    evaluation_type: assignment.evaluation_type,
    course: `${assignment.courses.course_code} ${assignment.courses.name}`,
    form_name: assignment.form_versions.forms.name,
    form_version_no: assignment.form_versions.version_no,
    evaluator: {
      id: evaluator.user_id,
      name: evaluator.users.name,
      profile_url: evaluator.users.profile_url,
      user_type_code: evaluator.users.user_types.code,
    },
    is_mine: evaluator.user_id === userId,
    target: target.students
      ? {
          type: 'student',
          code: target.students.student_code,
          name: target.students.name,
        }
      : target.users
        ? { type: 'user', code: target.users.username, name: target.users.name }
        : { type: 'group', code: '', name: target.groups?.name ?? '' },
    answered_count: response.evaluation_response_values.length,
    score: responseScoreOf(response),
  };
}

/** คะแนนที่บันทึกไว้ตอนส่ง (ตามเกณฑ์ของ rubric) — คำตอบที่ส่งก่อนมีการคิดคะแนนจะไม่มีค่านี้ */
function storedScoreOf(
  response: HistoryTaskRow['evaluation_responses'][number],
): EvaluationHistoryScoreModel | null {
  if (
    response.total_score == null ||
    response.max_score == null ||
    response.score_percent == null
  ) {
    return null;
  }
  return {
    raw: Number(response.total_score),
    max: Number(response.max_score),
    percent: Number(response.score_percent),
  };
}
