import { nowLocal } from '../../../../common/time.util';
import {
  AssignmentFormOptionModel,
  AssignmentState,
  AssignmentTargetCandidateModel,
  EvaluatorAssignmentModel,
} from '../entity/evaluator-assignment.model';
import {
  AssignmentFormOptionRow,
  EvaluatorAssignmentRow,
  SUBMITTED_TASK_CODES,
} from '../select/evaluator-assignment.select';

/** แปลงแบบฟอร์ม → ตัวเลือกของ wizard (null ถ้ายังไม่มีเวอร์ชันที่เผยแพร่) */
export function toAssignmentFormOption(
  row: AssignmentFormOptionRow,
): AssignmentFormOptionModel | null {
  const version = row.form_versions[0];
  if (!version) return null;
  return {
    id: row.id,
    form_version_id: version.id,
    name: row.name,
    scorable_field_count: version.form_sections.reduce(
      (sum, section) => sum + section.form_fields.length,
      0,
    ),
    rubrics: version.rubrics.map((rubric) => ({
      id: rubric.id,
      name: rubric.name,
      formula_type: rubric.formula_type,
      scoring_mode: rubric.scoring_mode,
      pass_threshold:
        rubric.pass_threshold == null ? null : Number(rubric.pass_threshold),
      criteria: rubric.rubric_criteria,
    })),
  };
}

/** ช่วงเวลาของการมอบหมาย คำนวณจากเวลาเริ่ม / ครบกำหนด (เวลาไทยแบบเดียวกับ DB) */
export function assignmentStateOf(startAt: Date, dueAt: Date): AssignmentState {
  const now = nowLocal().getTime();
  if (startAt.getTime() > now) return 'scheduled';
  if (dueAt.getTime() < now) return 'closed';
  return 'active';
}

/**
 * แปลงการมอบหมาย → การ์ด/กล่องรายละเอียดฝั่ง client
 * เกณฑ์อ่านจากหัวข้อที่ผู้ประเมินได้รับ (evaluation_assignments ไม่มี rubric_id)
 */
export function toEvaluatorAssignmentModel(
  row: EvaluatorAssignmentRow,
): EvaluatorAssignmentModel {
  const rubric =
    row.assignment_evaluators
      .flatMap((e) => e.assignment_evaluator_criteria)
      .map((c) => c.rubric_criteria.rubrics)[0] ?? null;
  const totalCriteria = rubric?._count.rubric_criteria ?? 0;

  const tasks = row.assignment_matches
    .map((m) => m.evaluation_tasks)
    .filter((task): task is NonNullable<typeof task> =>
      Boolean(task?.is_active),
    );

  return {
    id: row.id,
    title: row.title,
    description: row.description,
    evaluation_type: row.evaluation_type,
    status: assignmentStateOf(row.start_at, row.due_at),
    start_at: row.start_at,
    due_at: row.due_at,
    is_anonymous: row.is_anonymous,
    can_resubmit: row.can_resubmit,
    max_attempts: row.max_attempts,
    series: row.evaluation_series,
    round_no: row.round_no,
    weight: row.weight == null ? null : Number(row.weight),
    course: row.courses,
    form: row.form_versions.forms,
    rubric: rubric && {
      id: rubric.id,
      name: rubric.name,
      formula_type: rubric.formula_type,
      scoring_mode: rubric.scoring_mode,
      pass_threshold:
        rubric.pass_threshold == null ? null : Number(rubric.pass_threshold),
    },
    evaluators: row.assignment_evaluators.map((e) => ({
      id: e.user_id,
      name: e.users.name,
    })),
    targets: row.assignment_targets
      .map((t): AssignmentTargetCandidateModel | null => {
        if (t.students) {
          return {
            type: 'student',
            id: t.students.id,
            name: t.students.name,
            code: t.students.student_code,
          };
        }
        if (t.groups) {
          return {
            type: 'group',
            id: t.groups.id,
            name: t.groups.name,
            code: null,
          };
        }
        return null;
      })
      .filter((t): t is AssignmentTargetCandidateModel => t !== null),
    // ผู้ประเมินที่ได้รับแค่บางหัวข้อ = ถูกแบ่งหัวข้อ
    topic_split: row.assignment_evaluators
      .filter(
        (e) =>
          e.assignment_evaluator_criteria.length > 0 &&
          e.assignment_evaluator_criteria.length < totalCriteria,
      )
      .map((e) => ({
        evaluator_user_id: e.user_id,
        evaluator_name: e.users.name,
        topics: e.assignment_evaluator_criteria
          .map((c) => c.rubric_criteria)
          .sort((a, b) => a.sort_order - b.sort_order)
          .map((c) => c.label),
      })),
    task_count: tasks.length,
    submitted_count: tasks.filter((task) =>
      SUBMITTED_TASK_CODES.includes(task.statuses.code),
    ).length,
  };
}
