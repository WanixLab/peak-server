import { htmlToText } from '../../../../common/html.util';
import { toMyScoreItem } from '../../dashboard/mapper/my-score.mapper';
import {
  ScoreExportRowModel,
  ViewScoreAnswerModel,
  ViewScoreDetailModel,
  ViewScoreFieldModel,
  ViewScoreItemModel,
} from '../entity/view-score.model';
import {
  SemesterRow,
  ViewTargetDetailRow,
  ViewTargetRow,
} from '../select/view-score.select';

/** แปลงผู้ถูกประเมิน 1 แถว → แถวของตารางผลการประเมิน */
export function toViewScoreItem(
  row: ViewTargetRow,
  now: Date,
): ViewScoreItemModel {
  const item = toMyScoreItem(row, now, { ignoreRelease: true });
  const course = row.assignments.courses;
  return {
    ...item,
    assignment: {
      ...item.assignment,
      course: {
        id: course.id,
        course_code: course.course_code,
        name: course.name,
        faculty: course.departments.faculties,
      },
    },
    target: {
      ...item.target,
      name: row.students?.name ?? row.users?.name ?? row.groups?.name ?? '',
      code: row.students?.student_code ?? row.users?.username ?? '',
    },
  };
}

type DetailOption =
  ViewTargetDetailRow['assignments']['form_versions']['form_sections'][number]['form_fields'][number]['form_field_options'][number];
type DetailValue = NonNullable<
  ViewTargetDetailRow['assignment_matches'][number]['evaluation_tasks']
>['evaluation_responses'][number]['evaluation_response_values'][number];

/**
 * ตัวเลือกที่ตอบ — ปกติอยู่ใน evaluation_response_options
 * แต่ rating_scale เก็บเป็นค่า/คะแนนใน value_text หรือ value_number (เช่น "3") → จับคู่กับ option
 */
function optionIdsOf(value: DetailValue, options: DetailOption[]): string[] {
  const chosen = value.evaluation_response_options.map((o) => o.option_id);
  if (chosen.length || !options.length) return chosen;
  const raw = value.value_text ?? value.value_number?.toString() ?? null;
  if (raw == null || raw.trim() === '') return [];
  const match =
    options.find((o) => o.value != null && o.value === raw.trim()) ??
    options.find(
      (o) => o.score != null && Number(o.score) === Number(raw.trim()),
    );
  return match ? [match.id] : [];
}

/** คำถามของแบบฟอร์ม + คำตอบล่าสุดที่ส่งแล้วของผู้ประเมินแต่ละคน */
export function toViewScoreDetail(
  row: ViewTargetDetailRow,
): ViewScoreDetailModel {
  const formFields = row.assignments.form_versions.form_sections.flatMap(
    (section) => section.form_fields,
  );
  const optionsOf = new Map(
    formFields.map((field) => [field.id, field.form_field_options]),
  );
  const fields = formFields.map((field) => ({
    id: field.id,
    label: field.label,
    field_type: field.field_type,
    options: field.form_field_options.map(({ id, label }) => ({ id, label })),
  }));

  const responses = row.assignment_matches.flatMap((match) => {
    const task = match.evaluation_tasks?.is_active
      ? match.evaluation_tasks
      : null;
    const response = task?.evaluation_responses[0];
    if (!response) return [];
    return [
      {
        id: response.id,
        match_id: match.id,
        attempt_no: response.attempt_no,
        submitted_at: response.submitted_at as Date,
        answers: response.evaluation_response_values.map((value) => ({
          field_id: value.field_id,
          // textarea เก็บเป็น HTML จาก editor (เช่น <p>go</p>) — ส่งเป็นข้อความ
          value_text:
            value.value_text == null ? null : htmlToText(value.value_text),
          value_number:
            value.value_number == null ? null : Number(value.value_number),
          value_boolean: value.value_boolean,
          option_ids: optionIdsOf(value, optionsOf.get(value.field_id) ?? []),
        })),
      },
    ];
  });

  return { target_id: row.id, fields, responses };
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** "ปีการศึกษา / ภาคเรียน" ที่วันเริ่มงานตกอยู่ — end_date นับรวมทั้งวัน */
export function termOf(startAt: Date, semesters: SemesterRow[]) {
  const semester = semesters.find(
    (s) =>
      startAt >= s.start_date &&
      startAt.getTime() < s.end_date.getTime() + DAY_MS,
  );
  return semester ? `${semester.academic_years.year} / ${semester.name}` : null;
}

function answerText(
  field: ViewScoreFieldModel,
  answer: ViewScoreAnswerModel | undefined,
) {
  if (!answer) return 'ไม่ได้ตอบ';
  if (field.options.length) {
    const labels = answer.option_ids.map(
      (id) => field.options.find((o) => o.id === id)?.label ?? id,
    );
    return labels.length ? labels.join(', ') : 'ไม่ได้เลือก';
  }
  if (answer.value_boolean != null)
    return answer.value_boolean ? 'ใช่' : 'ไม่ใช่';
  const value = answer.value_number ?? answer.value_text;
  return value == null || value === '' ? 'ไม่ได้ตอบ' : String(value);
}

/** ผู้ถูกประเมิน 1 รายการ → หนึ่งแถวต่อผู้ประเมิน (คะแนนและคำตอบล่าสุดที่ส่งแล้ว) */
export function toScoreExportRows(
  item: ViewScoreItemModel,
  detail: ViewScoreDetailModel,
  term: string | null,
): ScoreExportRowModel[] {
  const responseOf = new Map(detail.responses.map((r) => [r.match_id, r]));
  return item.evaluators.map((evaluator, index) => {
    const response = evaluator.submitted_at
      ? responseOf.get(evaluator.match_id)
      : undefined;
    const answers = response
      ? detail.fields
          .map((field) => {
            const answer = response.answers.find(
              (a) => a.field_id === field.id,
            );
            return `${field.label}: ${answerText(field, answer)}`;
          })
          .join('\n')
      : '';
    return {
      id: evaluator.match_id,
      assignment_id: item.assignment.id,
      title: item.assignment.title,
      evaluation_type: item.assignment.evaluation_type,
      course_code: item.assignment.course.course_code,
      course_name: item.assignment.course.name,
      term,
      target_id: item.target.id,
      target_name: item.target.name,
      target_type: item.target.type,
      evaluator_name: evaluator.name ?? `ผู้ประเมินคนที่ ${index + 1}`,
      status: evaluator.submitted_at ? 'submitted' : 'pending',
      score: evaluator.score,
      is_passed: evaluator.submitted_at
        ? (item.result?.is_passed ?? null)
        : null,
      submitted_at: evaluator.submitted_at,
      answers,
    };
  });
}
