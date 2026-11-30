import {
  MyEvaluationTargetMemberModel,
  MyEvaluationTaskModel,
} from '../entity/my-evaluation.model';
import { MyTaskRow } from '../select/my-evaluation.select';

type GroupRow = NonNullable<
  MyTaskRow['assignment_matches']['assignment_targets']['groups']
>;

/** หัวหน้ากลุ่มขึ้นก่อน ที่เหลือเรียงตามชื่อ */
const ROLE_ORDER: Record<string, number> = { LEADER: 0 };

/** สมาชิกของกลุ่มในรายวิชาของงานประเมิน (กลุ่มเดียวกันอาจมีสมาชิกต่างกันในแต่ละวิชา) */
function membersOf(
  group: GroupRow | null,
  courseId: string,
): MyEvaluationTargetMemberModel[] {
  const seen = new Set<string>();
  return (group?.group_members ?? [])
    .filter(
      (m) =>
        m.course_id === courseId && !seen.has(m.user_id) && seen.add(m.user_id),
    )
    .map((m) => ({
      user_id: m.user_id,
      code: m.users.students?.student_code ?? '',
      name: m.users.name,
      role: m.user_types.code,
      role_name: m.user_types.name,
      position: m.position,
    }))
    .sort(
      (a, b) =>
        (ROLE_ORDER[a.role] ?? 1) - (ROLE_ORDER[b.role] ?? 1) ||
        a.name.localeCompare(b.name, 'th'),
    );
}

/** แปลงงานประเมิน → การ์ด / หน้าทำแบบประเมินฝั่ง client */
export function toMyEvaluationTask(
  row: MyTaskRow,
  hiddenFieldIds: string[],
  userId: string,
  levelCriteriaIds: string[],
): MyEvaluationTaskModel {
  const match = row.assignment_matches;
  const evaluator = match.assignment_evaluators;
  const assignment = match.evaluation_assignments;
  const target = match.assignment_targets;
  const response = row.evaluation_responses[0] ?? null;
  // ขยายเวลารายผู้ประเมิน + เปิดให้แก้รายงาน -> ส่งค่าที่มีผลจริงให้ client ใช้ตรรกะเดิมได้
  const dueAt =
    evaluator.extended_due_at && evaluator.extended_due_at > assignment.due_at
      ? evaluator.extended_due_at
      : assignment.due_at;
  const maxAttempts =
    (assignment.can_resubmit ? assignment.max_attempts : 1) +
    row.extra_attempts;

  return {
    id: row.id,
    assignment_match_id: row.assignment_match_id,
    assignment: {
      id: assignment.id,
      title: assignment.title,
      evaluation_type: assignment.evaluation_type,
      course: `${assignment.courses.course_code} ${assignment.courses.name}`,
      start_at: assignment.start_at,
      due_at: dueAt,
      can_resubmit: assignment.can_resubmit || row.extra_attempts > 0,
      max_attempts: maxAttempts,
      closed_at: assignment.closed_at,
      form_version: assignment.form_versions,
    },
    target: target.students
      ? {
          type: 'student',
          code: target.students.student_code,
          name: target.students.name,
          profile_url: target.students.users.profile_url,
          user_type_code: target.students.users.user_types.code,
        }
      : target.users
        ? {
            type: 'user',
            code: target.users.username,
            name: target.users.name,
            profile_url: target.users.profile_url,
            user_type_code: target.users.user_types.code,
          }
        : {
            type: 'group',
            code: '',
            name: target.groups?.name ?? '',
            members: membersOf(target.groups, assignment.course_id),
          },
    evaluator: {
      id: evaluator.user_id,
      name: evaluator.users.name,
      profile_url: evaluator.users.profile_url,
      user_type_code: evaluator.users.user_types.code,
    },
    submitted_count: row._count.evaluation_responses,
    is_mine: evaluator.user_id === userId,
    hidden_field_ids: hiddenFieldIds,
    level_criteria_ids: levelCriteriaIds,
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
      level_scores: response.evaluation_response_scores.flatMap((score) =>
        score.rubric_criteria_id && score.rubric_level_id
          ? [
              {
                rubric_criteria_id: score.rubric_criteria_id,
                rubric_level_id: score.rubric_level_id,
              },
            ]
          : [],
      ),
    },
  };
}
