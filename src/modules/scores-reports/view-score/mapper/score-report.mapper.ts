import { Prisma } from '@prisma/client';
import {
  ReportAnswerModel,
  ReportAssignmentModel,
  ReportFieldModel,
  ReportMatchModel,
  ReportStatusModel,
  ReportTargetModel,
} from '../entity/score-report.model';
import {
  ReportAnswerFnRow,
  ReportAssignmentFnRow,
  ReportMatchFnRow,
  ReportTargetFnRow,
  ScoreReportExtraRow,
} from '../select/score-report.select';

type FieldRow =
  ScoreReportExtraRow['form_versions']['form_sections'][number]['form_fields'][number];
type MemberRow = NonNullable<
  ScoreReportExtraRow['assignment_targets'][number]['groups']
>['group_members'][number];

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
  // ตัวเลือกแบบระดับ — คำตอบเก็บเป็นค่าของตัวเลือกใน value_text จึงแปลงกลับเป็น option id
  rating_scale: 'CHOICE',
  likert: 'CHOICE',
  emoji: 'CHOICE',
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

/** ข้อมูลของงานหนึ่งจาก function ใน DB + ส่วนที่ดึงเพิ่มด้วย Prisma */
export interface ScoreReportSource {
  assignment: ReportAssignmentFnRow;
  extra: ScoreReportExtraRow | undefined;
  targets: ReportTargetFnRow[];
  matches: ReportMatchFnRow[];
}

const num = (value: Prisma.Decimal | null): number | null =>
  value == null ? null : Number(value);

function toField(field: FieldRow): ReportFieldModel {
  const type = FIELD_TYPE[field.field_type] ?? 'TEXT';
  return {
    id: field.id,
    label: field.label,
    type,
    ...(type === 'CHOICE' || type === 'MULTIPLE_CHOICE'
      ? {
          options: field.form_field_options.map(({ id, label }) => ({
            id,
            label,
          })),
        }
      : {}),
  };
}

type OptionRow = FieldRow['form_field_options'][number];

/** ค่าใน value_text / value_number -> option id (ตรงกับค่าของตัวเลือกก่อน แล้วค่อยคะแนน) */
function optionIdOf(
  value: ReportAnswerFnRow,
  options: OptionRow[],
): string | null {
  const raw = (
    value.value_text ??
    (value.value_number != null ? String(value.value_number) : '')
  ).trim();
  if (!raw) return null;
  const match =
    options.find((o) => o.id === raw) ??
    options.find((o) => o.value != null && o.value.trim() === raw) ??
    (NUMERIC_TEXT.test(raw)
      ? (options.find(
          (o) =>
            o.value != null &&
            NUMERIC_TEXT.test(o.value.trim()) &&
            Number(o.value) === Number(raw),
        ) ??
        options.find((o) => o.score != null && Number(o.score) === Number(raw)))
      : undefined);
  return match?.id ?? null;
}

function answerOf(
  value: ReportAnswerFnRow,
  type: string,
  options: OptionRow[] = [],
): ReportAnswerModel['value'] {
  const optionIds = value.option_ids ?? [];
  switch (type) {
    case 'MULTIPLE_CHOICE':
      return optionIds.length
        ? optionIds
        : value.option_id
          ? [value.option_id]
          : [];
    case 'CHOICE':
      return value.option_id ?? optionIds[0] ?? optionIdOf(value, options);
    case 'BOOLEAN':
      return value.value_boolean;
    case 'NUMBER': {
      if (value.value_number != null) return Number(value.value_number);
      const text = value.value_text?.trim();
      if (text && NUMERIC_TEXT.test(text)) return Number(text);
      return text ?? null;
    }
    case 'DATE':
      return value.value_date ?? value.value_text;
    case 'DATETIME':
      return value.value_datetime ?? value.value_text;
    default:
      return value.value_text;
  }
}

function toTarget(
  target: ReportTargetFnRow,
  courseId: string,
  members: MemberRow[],
): ReportTargetModel {
  return {
    id: target.id,
    assignment_id: target.assignment_id,
    target_type: target.target_type,
    student_id: target.student_id,
    group_id: target.group_id,
    entity_id: target.entity_id,
    name: target.name,
    code: target.code,
    user_id: target.user_id,
    member_user_ids: target.member_user_ids,
    // ใครอยู่ในทีม — แสดงในหน้ารายละเอียดผลของกลุ่ม
    members: members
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

/** Decimal | null → number | null (pass mark in %). */
function passThresholdOf(
  value: { toString(): string } | null | undefined,
): number | null {
  return value == null ? null : Number(value.toString());
}

function toMatch(
  match: ReportMatchFnRow,
  fieldTypeOf: Map<string, string>,
  hideEvaluator: boolean,
  optionsOf: Map<string, OptionRow[]>,
): ReportMatchModel {
  return {
    id: match.id,
    assignment_id: match.assignment_id,
    assignment_evaluator_id: hideEvaluator ? '' : match.assignment_evaluator_id,
    assignment_target_id: match.assignment_target_id,
    evaluator: hideEvaluator
      ? {
          id: '',
          assignment_id: match.assignment_id,
          user_id: '',
          user: { id: '', username: '', name: '', profile_url: null },
        }
      : {
          id: match.assignment_evaluator_id,
          assignment_id: match.assignment_id,
          user_id: match.evaluator_user_id,
          user: {
            id: match.evaluator_user_id,
            username: match.evaluator_username,
            name: match.evaluator_name,
            profile_url: match.evaluator_profile_url,
          },
        },
    task: {
      id: match.task_id ?? '',
      status: TASK_STATUS[match.task_status_code] ?? TASK_STATUS.PENDING,
      assignment_match_id: match.id,
      started_at: match.task_started_at,
      completed_at: match.task_completed_at,
      latest_response: match.response_id
        ? {
            id: match.response_id,
            status: SUBMITTED_RESPONSE,
            evaluation_task_id: match.task_id ?? '',
            attempt_no: match.attempt_no ?? 0,
            answers: (match.answers ?? [])
              .filter((v) => fieldTypeOf.has(v.field_id))
              .map((v) => ({
                field_id: v.field_id,
                value: answerOf(
                  v,
                  fieldTypeOf.get(v.field_id)!,
                  optionsOf.get(v.field_id),
                ),
              })),
            started_at: match.response_started_at,
            submitted_at: match.submitted_at,
            total_score: num(match.total_score),
            max_score: num(match.max_score),
            score_percent: num(match.score_percent),
            is_passed: match.is_passed,
          }
        : null,
    },
  };
}

/** แปลงงานประเมิน 1 งาน -> โมเดลรายงาน */
export function toReportAssignment(
  { assignment: row, extra, targets, matches }: ScoreReportSource,
  hideAnonymousEvaluators: boolean,
): ReportAssignmentModel {
  const formFields = (extra?.form_versions.form_sections ?? []).flatMap(
    (section) => section.form_fields,
  );
  const fields = formFields.map(toField);
  const optionsOf = new Map(
    formFields.map((f) => [f.id, f.form_field_options]),
  );
  const fieldTypeOf = new Map(fields.map((f) => [f.id, f.type]));
  const hideEvaluator = hideAnonymousEvaluators && row.is_anonymous;
  const membersOf = new Map(
    (extra?.assignment_targets ?? []).map((t) => [
      t.id,
      t.groups?.group_members ?? [],
    ]),
  );
  const series = extra?.evaluation_series;

  return {
    id: row.id,
    status: ASSIGNMENT_STATUS[row.status_code] ?? ASSIGNMENT_STATUS.ACTIVE,
    form_version_id: row.form_version_id,
    has_scoring: row.has_scoring,
    fields,
    course_id: row.course_id,
    title: row.title,
    description: row.description ?? '',
    evaluation_type: row.evaluation_type,
    start_at: row.start_at,
    due_at: row.due_at,
    is_anonymous: row.is_anonymous,
    can_resubmit: row.can_resubmit,
    max_attempts: row.max_attempts,
    pass_threshold: passThresholdOf(
      extra?.form_versions.rubrics[0]?.pass_threshold,
    ),
    closed_at: extra?.closed_at ?? null,
    results_released_at: extra?.results_released_at ?? null,
    term:
      row.academic_year != null && row.semester_name != null
        ? {
            academic_year: row.academic_year,
            semester: row.semester_name,
            is_estimated: row.is_term_estimated ?? false,
          }
        : null,
    series:
      series?.is_active && extra?.round_no != null
        ? {
            id: series.id,
            code: series.code,
            name: series.name,
            score_method: series.score_method,
            total_rounds: series.total_rounds,
            round_no: extra.round_no,
            weight: extra.weight == null ? null : Number(extra.weight),
          }
        : null,
    course: {
      id: row.course_id,
      status_id: row.course_status_id,
      department_id: row.department_id,
      course_code: row.course_code,
      name: row.course_name,
      assessment_type: row.assessment_type,
      department: {
        id: row.department_id,
        faculty_id: row.faculty_id,
        code: row.department_code,
        name: row.department_name,
        faculty: {
          id: row.faculty_id,
          code: row.faculty_code,
          name: row.faculty_name,
        },
      },
    },
    targets: targets.map((t) =>
      toTarget(t, row.course_id, membersOf.get(t.id) ?? []),
    ),
    matches: matches.map((m) =>
      toMatch(m, fieldTypeOf, hideEvaluator, optionsOf),
    ),
    results: (extra?.evaluation_results ?? []).map((r) => ({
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
