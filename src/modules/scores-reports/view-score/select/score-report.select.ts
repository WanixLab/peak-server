import { Prisma } from '@prisma/client';

// ข้อมูลหลักของรายงานคะแนนมาจาก function ใน DB:
//   get_score_report_assignment_list() — งานประเมิน + วิชา/สาขา/คณะ + เทอม + สถานะ
//   get_score_report_target_list()     — เป้าหมายของแต่ละงาน
//   get_score_report_match_list()      — คู่ผู้ประเมิน–เป้าหมาย + คำตอบล่าสุด
// ส่วนที่ function ไม่มี ดึงด้วย Prisma (scoreReportExtraSelect)

/** 1 แถวจาก get_score_report_assignment_list() */
export interface ReportAssignmentFnRow {
  id: string;
  title: string;
  description: string | null;
  evaluation_type: string;
  status_code: string;
  start_at: Date;
  due_at: Date;
  is_anonymous: boolean;
  can_resubmit: boolean;
  max_attempts: number;
  form_version_id: string;
  has_scoring: boolean;
  course_id: string;
  course_code: string;
  course_name: string;
  course_status_id: string;
  assessment_type: string;
  department_id: string;
  department_code: string;
  department_name: string;
  faculty_id: string;
  faculty_code: string;
  faculty_name: string;
  academic_year: number | null;
  semester_name: string | null;
  is_term_estimated: boolean | null;
  created_by: string;
  created_at: Date | null;
}

/** 1 แถวจาก get_score_report_target_list() */
export interface ReportTargetFnRow {
  id: string;
  assignment_id: string;
  target_type: string;
  student_id: string | null;
  group_id: string | null;
  entity_id: string;
  name: string;
  code: string;
  user_id: string | null;
  member_user_ids: string[];
}

/** คำตอบดิบ 1 ข้อใน answers (jsonb) ของ get_score_report_match_list() */
export interface ReportAnswerFnRow {
  field_id: string;
  option_id: string | null;
  value_text: string | null;
  value_number: number | string | null;
  value_boolean: boolean | null;
  /** 'YYYY-MM-DD' */
  value_date: string | null;
  /** ISO 8601 */
  value_datetime: string | null;
  option_ids: string[];
}

/** 1 แถวจาก get_score_report_match_list() */
export interface ReportMatchFnRow {
  id: string;
  assignment_id: string;
  assignment_evaluator_id: string;
  assignment_target_id: string;
  evaluator_user_id: string;
  evaluator_username: string;
  evaluator_name: string;
  evaluator_profile_url: string | null;
  task_id: string | null;
  task_status_code: string;
  task_started_at: Date | null;
  task_completed_at: Date | null;
  response_id: string | null;
  attempt_no: number | null;
  response_started_at: Date | null;
  submitted_at: Date | null;
  total_score: Prisma.Decimal | null;
  max_score: Prisma.Decimal | null;
  score_percent: Prisma.Decimal | null;
  is_passed: boolean | null;
  answers: ReportAnswerFnRow[] | null;
}

/** ส่วนที่ function ใน DB ไม่มี: ครั้ง, ช่องในแบบฟอร์ม, ผลสรุป, รายชื่อสมาชิกทีม */
export const scoreReportExtraSelect = {
  id: true,
  closed_at: true,
  results_released_at: true,
  // ครั้ง (ถ้างานนี้อยู่ในชุดการประเมิน) — การ์ดความคืบหน้ารายครั้งหน้า score/my-scores
  round_no: true,
  weight: true,
  evaluation_series: {
    select: {
      id: true,
      code: true,
      name: true,
      score_method: true,
      total_rounds: true,
      is_active: true,
    },
  },
  form_versions: {
    select: {
      // เกณฑ์ผ่าน (%) — rubric ที่ใช้คิดคะแนน: rubric แรกที่ active ของ form version (เหมือน evaluation-scoring)
      rubrics: {
        where: { is_active: true },
        orderBy: { created_at: 'asc' },
        take: 1,
        select: { pass_threshold: true },
      },
      form_sections: {
        where: { is_active: true },
        orderBy: { sort_order: 'asc' },
        select: {
          form_fields: {
            where: { is_active: true },
            orderBy: { sort_order: 'asc' },
            select: {
              id: true,
              label: true,
              field_type: true,
              form_field_options: {
                where: { is_active: true },
                orderBy: { sort_order: 'asc' },
                select: { id: true, label: true, value: true, score: true },
              },
            },
          },
        },
      },
    },
  },
  assignment_targets: {
    where: { is_active: true, group_id: { not: null } },
    select: {
      id: true,
      groups: {
        select: {
          group_members: {
            where: { is_active: true },
            orderBy: { created_at: 'asc' },
            select: {
              user_id: true,
              course_id: true,
              position: true,
              user_types: { select: { name: true } },
              users: {
                select: {
                  name: true,
                  students: { select: { student_code: true, is_active: true } },
                },
              },
            },
          },
        },
      },
    },
  },
  evaluation_results: {
    where: { is_active: true },
    select: {
      id: true,
      assignment_id: true,
      assignment_target_id: true,
      final_score: true,
      max_score: true,
      score_percent: true,
      evaluator_count: true,
      is_passed: true,
      calculated_at: true,
    },
  },
} satisfies Prisma.evaluation_assignmentsSelect;

export type ScoreReportExtraRow = Prisma.evaluation_assignmentsGetPayload<{
  select: typeof scoreReportExtraSelect;
}>;
