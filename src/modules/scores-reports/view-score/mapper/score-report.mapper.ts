import { Prisma } from '@prisma/client';
import { nowLocal, toLocalTime } from '../../../../common/time.util';
import {
  ReportAnswerModel,
  ReportAssignmentModel,
  ReportFieldModel,
  ReportMatchModel,
  ReportStatusModel,
  ReportTargetModel,
  ReportTermModel,
} from '../entity/score-report.model';
import { ScoreReportRow, SemesterRow } from '../select/score-report.select';

type MatchRow = ScoreReportRow['assignment_matches'][number];
type ResponseRow = NonNullable<
  MatchRow['evaluation_tasks']
>['evaluation_responses'][number];
type ValueRow = ResponseRow['evaluation_response_values'][number];
type FieldRow =
  ScoreReportRow['form_versions']['form_sections'][number]['form_fields'][number];

const DAY_MS = 86_400_000;
const NUMERIC_TEXT = /^-?\d+(\.\d+)?$/;

/** ชนิดช่องในแบบฟอร์ม -> ชนิดคำตอบในรายงาน */
const FIELD_TYPE: Record<string, string> = {
  radio: 'CHOICE',
  dropdown: 'CHOICE',
  checkbox: 'MULTIPLE_CHOICE',
  yes_no: 'BOOLEAN',
  date: 'DATE',
  datetime: 'DATETIME',
  number: 'NUMBER',
  rating_scale: 'NUMBER',
  star_rating: 'NUMBER',
  linear_scale: 'NUMBER',
};

const ASSIGNMENT_STATUS: Record<string, ReportStatusModel> = {
  SCHEDULED: { id: 'SCHEDULED', code: 'SCHEDULED', name: 'ตั้งเวลาไว้' },
  ACTIVE: { id: 'ACTIVE', code: 'ACTIVE', name: 'กำลังดำเนินการ' },
  CLOSED: { id: 'CLOSED', code: 'CLOSED', name: 'ปิดแล้ว' },
};

const TASK_STATUS: Record<string, ReportStatusModel> = {
  PENDING: { id: 'PENDING', code: 'PENDING', name: 'รอดำเนินการ' },
  IN_PROGRESS: { id: 'IN_PROGRESS', code: 'IN_PROGRESS', name: 'กำลังประเมิน' },
  COMPLETED: { id: 'COMPLETED', code: 'COMPLETED', name: 'เสร็จสิ้น' },
};

const SUBMITTED_RESPONSE: ReportStatusModel = {
  id: 'SUBMITTED',
  code: 'SUBMITTED',
  name: 'ส่งแล้ว',
};

export interface ScoreReportMapOptions {
  /** ปิดชื่อผู้ประเมินของงานแบบไม่เปิดเผยตัวตน (มุมมองของผู้ถูกประเมิน) */
  hideAnonymousEvaluators: boolean;
  semesters: SemesterRow[];
}

const num = (value: Prisma.Decimal | null): number | null =>
  value == null ? null : Number(value);

function assignmentStatusOf(startAt: Date, dueAt: Date): ReportStatusModel {
  const now = nowLocal().getTime();
  if (startAt.getTime() > now) return ASSIGNMENT_STATUS.SCHEDULED;
  if (dueAt.getTime() < now) return ASSIGNMENT_STATUS.CLOSED;
  return ASSIGNMENT_STATUS.ACTIVE;
}

/**
 * ภาคการศึกษาของงาน จากวันเริ่มงาน (วันที่ของภาคเก็บเป็น date จึงเลื่อนเป็นเวลาไทยก่อนเทียบ)
 * ถ้าวันเริ่มไม่ตกอยู่ในภาคไหน ใช้ภาคที่ช่วงวันใกล้ที่สุดแทน และติด is_estimated = true
 */
function termOf(
  startAt: Date,
  semesters: SemesterRow[],
): ReportTermModel | null {
  const at = startAt.getTime();
  let nearest: { semester: SemesterRow; distance: number } | null = null;
  for (const semester of semesters) {
    const start = toLocalTime(semester.start_date).getTime();
    const end = toLocalTime(semester.end_date).getTime() + DAY_MS;
    const distance = at < start ? start - at : at >= end ? at - end + 1 : 0;
    if (!nearest || distance < nearest.distance) {
      nearest = { semester, distance };
    }
    if (distance === 0) break;
  }
  if (!nearest) return null;
  return {
    academic_year: nearest.semester.academic_years.year,
    semester: nearest.semester.name,
    is_estimated: nearest.distance > 0,
  };
}

function toField(field: FieldRow): ReportFieldModel {
  const type = FIELD_TYPE[field.field_type] ?? 'TEXT';
  return {
    id: field.id,
    label: field.label,
    type,
    ...(type === 'CHOICE' || type === 'MULTIPLE_CHOICE'
      ? { options: field.form_field_options }
      : {}),
  };
}

function answerOf(value: ValueRow, type: string): ReportAnswerModel['value'] {
  const optionIds = value.evaluation_response_options.map((o) => o.option_id);
  switch (type) {
    case 'MULTIPLE_CHOICE':
      return optionIds.length
        ? optionIds
        : value.option_id
          ? [value.option_id]
          : [];
    case 'CHOICE':
      return value.option_id ?? optionIds[0] ?? null;
    case 'BOOLEAN':
      return value.value_boolean;
    case 'NUMBER': {
      if (value.value_number != null) return Number(value.value_number);
      const text = value.value_text?.trim();
      if (text && NUMERIC_TEXT.test(text)) return Number(text);
      return text ?? null;
    }
    case 'DATE':
      return value.value_date?.toISOString().slice(0, 10) ?? value.value_text;
    case 'DATETIME':
      return value.value_datetime?.toISOString() ?? value.value_text;
    default:
      return value.value_text;
  }
}

function toTarget(
  target: ScoreReportRow['assignment_targets'][number],
  courseId: string,
): ReportTargetModel {
  const isGroup = target.group_id != null;
  return {
    id: target.id,
    assignment_id: target.assignment_id,
    target_type: isGroup ? 'GROUP' : 'STUDENT',
    student_id: target.student_id,
    group_id: target.group_id,
    entity_id: (target.student_id ?? target.group_id)!,
    name: target.students?.name ?? target.groups?.name ?? '',
    code: target.students?.student_code ?? '',
    user_id: target.students?.user_id ?? null,
    member_user_ids: [
      ...new Set(
        (target.groups?.group_members ?? [])
          .filter((m) => m.course_id === courseId)
          .map((m) => m.user_id),
      ),
    ],
    // ใครอยู่ในทีม — แสดงในหน้ารายละเอียดผลของกลุ่ม
    members: (target.groups?.group_members ?? [])
      .filter((m) => m.course_id === courseId)
      .map((m) => ({
        user_id: m.user_id,
        name: m.users.name,
        student_code: m.users.students?.is_active
          ? m.users.students.student_code
          : null,
        role: m.user_types?.name ?? null,
        position: m.position,
      })),
  };
}

function toMatch(
  match: MatchRow,
  fieldTypeOf: Map<string, string>,
  hideEvaluator: boolean,
): ReportMatchModel {
  const evaluator = match.assignment_evaluators;
  const task = match.evaluation_tasks?.is_active
    ? match.evaluation_tasks
    : null;
  const response = task?.evaluation_responses[0] ?? null;

  const status = task?.completed_at
    ? TASK_STATUS.COMPLETED
    : task?.started_at
      ? TASK_STATUS.IN_PROGRESS
      : TASK_STATUS.PENDING;

  return {
    id: match.id,
    assignment_id: match.assignment_id,
    assignment_evaluator_id: hideEvaluator ? '' : match.assignment_evaluator_id,
    assignment_target_id: match.assignment_target_id,
    evaluator: hideEvaluator
      ? {
          id: '',
          assignment_id: evaluator.assignment_id,
          user_id: '',
          user: { id: '', username: '', name: '', profile_url: null },
        }
      : {
          id: evaluator.id,
          assignment_id: evaluator.assignment_id,
          user_id: evaluator.user_id,
          user: evaluator.users,
        },
    task: {
      id: task?.id ?? '',
      status,
      assignment_match_id: match.id,
      started_at: task?.started_at ?? null,
      completed_at: task?.completed_at ?? null,
      latest_response: response && {
        id: response.id,
        status: SUBMITTED_RESPONSE,
        evaluation_task_id: response.evaluation_task_id,
        attempt_no: response.attempt_no,
        answers: response.evaluation_response_values
          .filter((v) => fieldTypeOf.has(v.field_id))
          .map((v) => ({
            field_id: v.field_id,
            value: answerOf(v, fieldTypeOf.get(v.field_id)!),
          })),
        started_at: response.started_at,
        submitted_at: response.submitted_at,
        total_score: num(response.total_score),
        max_score: num(response.max_score),
        score_percent: num(response.score_percent),
        is_passed: response.is_passed,
      },
    },
  };
}

/** แปลงงานประเมิน 1 งาน -> โมเดลรายงาน */
export function toReportAssignment(
  row: ScoreReportRow,
  options: ScoreReportMapOptions,
): ReportAssignmentModel {
  const fields = row.form_versions.form_sections
    .flatMap((section) => section.form_fields)
    .map(toField);
  const fieldTypeOf = new Map(fields.map((f) => [f.id, f.type]));
  const hideEvaluator = options.hideAnonymousEvaluators && row.is_anonymous;
  const course = row.courses;

  return {
    id: row.id,
    status: assignmentStatusOf(row.start_at, row.due_at),
    form_version_id: row.form_version_id,
    has_scoring: row.form_versions.rubrics.length > 0,
    fields,
    course_id: row.course_id,
    title: row.title,
    description: row.description ?? '',
    evaluation_type: row.evaluation_type.toUpperCase(),
    start_at: row.start_at,
    due_at: row.due_at,
    is_anonymous: row.is_anonymous,
    can_resubmit: row.can_resubmit,
    max_attempts: row.max_attempts,
    term: termOf(row.start_at, options.semesters),
    series:
      row.evaluation_series?.is_active && row.round_no != null
        ? {
            id: row.evaluation_series.id,
            code: row.evaluation_series.code,
            name: row.evaluation_series.name,
            score_method: row.evaluation_series.score_method,
            total_rounds: row.evaluation_series.total_rounds,
            round_no: row.round_no,
            weight: row.weight == null ? null : Number(row.weight),
          }
        : null,
    course: {
      id: course.id,
      status_id: course.status_id,
      department_id: course.department_id,
      course_code: course.course_code,
      name: course.name,
      assessment_type: course.assessment_type.toUpperCase(),
      department: {
        id: course.departments.id,
        faculty_id: course.departments.faculty_id,
        code: course.departments.code,
        name: course.departments.name,
        faculty: course.departments.faculties,
      },
    },
    targets: row.assignment_targets.map((t) => toTarget(t, row.course_id)),
    matches: row.assignment_matches.map((m) =>
      toMatch(m, fieldTypeOf, hideEvaluator),
    ),
    results: row.evaluation_results.map((r) => ({
      id: r.id,
      assignment_id: r.assignment_id,
      assignment_target_id: r.assignment_target_id,
      final_score: num(r.final_score),
      max_score: num(r.max_score),
      score_percent: num(r.score_percent),
      evaluator_count: r.evaluator_count,
      is_passed: r.is_passed,
      calculated_at: r.calculated_at,
    })),
  };
}
