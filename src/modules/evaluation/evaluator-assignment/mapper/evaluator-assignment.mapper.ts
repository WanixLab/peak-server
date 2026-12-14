import { Prisma } from '@prisma/client';
import { nowLocal } from '../../../../common/time.util';
import {
  AssignmentFormOptionModel,
  AssignmentResultRowModel,
  AssignmentState,
  AssignmentTargetCandidateModel,
  EvaluatorAssignmentModel,
} from '../entity/evaluator-assignment.model';
import {
  AssignmentFormOptionRow,
  assignmentResultTargetSelect,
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
  // งานที่ส่งแล้วต่อผู้ประเมิน / ผู้ถูกประเมิน (ใช้ล็อกและติดป้ายในหน้าแก้ไข)
  const submittedBy = new Map<string, number>();
  for (const m of row.assignment_matches) {
    const task = m.evaluation_tasks;
    if (
      !task?.is_active ||
      !SUBMITTED_TASK_CODES.includes(task.statuses.code)
    ) {
      continue;
    }
    for (const key of [m.assignment_evaluator_id, m.assignment_target_id]) {
      submittedBy.set(key, (submittedBy.get(key) ?? 0) + 1);
    }
  }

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
    series: row.evaluation_series && {
      id: row.evaluation_series.id,
      code: row.evaluation_series.code,
      name: row.evaluation_series.name,
      total_rounds: row.evaluation_series.total_rounds,
      round_count: row.evaluation_series.evaluation_assignments.length,
      scored_round_count: row.evaluation_series.evaluation_assignments.filter(
        (a) => a._count.evaluation_results > 0,
      ).length,
    },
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
      profile_url: e.users.profile_url || null,
      user_type: e.users.user_types,
      submitted_count: submittedBy.get(e.id) ?? 0,
    })),
    targets: row.assignment_targets
      .map((t): AssignmentTargetCandidateModel | null => {
        if (t.students) {
          return {
            type: 'student',
            id: t.students.id,
            name: t.students.name,
            code: t.students.student_code,
            user_type: t.students.users?.user_types ?? null,
            submitted_count: submittedBy.get(t.id) ?? 0,
          };
        }
        if (t.users) {
          return {
            type: 'user',
            id: t.users.id,
            name: t.users.name,
            code: t.users.username,
            user_type: t.users.user_types,
            submitted_count: submittedBy.get(t.id) ?? 0,
          };
        }
        if (t.groups) {
          return {
            type: 'group',
            id: t.groups.id,
            name: t.groups.name,
            code: null,
            user_type: null,
            submitted_count: submittedBy.get(t.id) ?? 0,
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
    scored_target_count: row._count.evaluation_results,
  };
}

const num = (value: { toString(): string } | null) =>
  value == null ? null : Number(value);

/** ผู้ถูกประเมิน 1 ราย -> แถวในตารางผลคะแนนของการมอบหมาย */
export function toAssignmentResultRow(
  row: Prisma.assignment_targetsGetPayload<{
    select: typeof assignmentResultTargetSelect;
  }>,
): AssignmentResultRowModel {
  const tasks = row.assignment_matches
    .map((m) => m.evaluation_tasks)
    .filter((task): task is NonNullable<typeof task> =>
      Boolean(task?.is_active),
    );
  const result = row.evaluation_results[0] ?? null;
  return {
    target: row.students
      ? {
          type: 'student',
          id: row.students.id,
          name: row.students.name,
          code: row.students.student_code,
        }
      : row.users
        ? {
            type: 'user',
            id: row.users.id,
            name: row.users.name,
            code: row.users.username,
          }
        : {
            type: 'group',
            id: row.groups?.id ?? row.id,
            name: row.groups?.name ?? '-',
            code: null,
          },
    task_count: tasks.length,
    submitted_count: tasks.filter((task) =>
      SUBMITTED_TASK_CODES.includes(task.statuses.code),
    ).length,
    result: result && {
      final_score: num(result.final_score),
      max_score: num(result.max_score),
      score_percent: num(result.score_percent),
      is_passed: result.is_passed,
      evaluator_count: result.evaluator_count,
      calculated_at: result.calculated_at,
      details: result.evaluation_result_details
        .filter((d) => d.rubric_criteria)
        .sort(
          (a, b) =>
            a.rubric_criteria!.sort_order - b.rubric_criteria!.sort_order,
        )
        .map((d) => ({
          rubric_criteria_id: d.rubric_criteria!.id,
          label: d.rubric_criteria!.label,
          score: num(d.score),
          max_score: num(d.max_score),
          weight: num(d.weight),
        })),
    },
  };
}
