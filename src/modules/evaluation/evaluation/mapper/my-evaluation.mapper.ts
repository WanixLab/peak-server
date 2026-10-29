import { MyEvaluationTaskModel } from '../entity/my-evaluation.model';
import { MyTaskRow } from '../select/my-evaluation.select';

/** แปลงงานประเมิน → การ์ด / หน้าทำแบบประเมินฝั่ง client */
export function toMyEvaluationTask(
  row: MyTaskRow,
  hiddenFieldIds: string[],
  userId: string,
): MyEvaluationTaskModel {
  const match = row.assignment_matches;
  const evaluator = match.assignment_evaluators;
  const assignment = match.evaluation_assignments;
  const target = match.assignment_targets;
  const response = row.evaluation_responses[0] ?? null;

  return {
    id: row.id,
    assignment_match_id: row.assignment_match_id,
    assignment: {
      id: assignment.id,
      title: assignment.title,
      evaluation_type: assignment.evaluation_type,
      course: `${assignment.courses.course_code} · ${assignment.courses.name}`,
      start_at: assignment.start_at,
      due_at: assignment.due_at,
      can_resubmit: assignment.can_resubmit,
      max_attempts: assignment.max_attempts,
      form_version: assignment.form_versions,
    },
    target: target.students
      ? {
          type: 'student',
          code: target.students.student_code,
          name: target.students.name,
        }
      : { type: 'group', code: '', name: target.groups?.name ?? '' },
    evaluator: { id: evaluator.user_id, name: evaluator.users.name },
    is_mine: evaluator.user_id === userId,
    hidden_field_ids: hiddenFieldIds,
    response: response && {
      attempt_no: response.attempt_no,
      submitted_at: response.submitted_at,
      saved_at: response.updated_at ?? response.created_at,
      values: response.evaluation_response_values.map((value) => ({
        field_id: value.field_id,
        value_text: value.value_text,
        value_number:
          value.value_number == null ? null : Number(value.value_number),
        value_boolean: value.value_boolean,
        option_ids: value.evaluation_response_options.map((o) => o.option_id),
      })),
    },
  };
}
