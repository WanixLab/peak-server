import { Prisma } from '@prisma/client';

/**
 * งานประเมินพร้อมทุกอย่างที่หน้ารายงานคะแนนใช้:
 * วิชา/คณะ, ช่องในแบบฟอร์ม, เป้าหมาย, คู่ผู้ประเมิน–เป้าหมาย + คำตอบล่าสุด, ผลสรุป
 */
export const scoreReportSelect = {
  id: true,
  title: true,
  description: true,
  evaluation_type: true,
  start_at: true,
  due_at: true,
  is_anonymous: true,
  can_resubmit: true,
  max_attempts: true,
  form_version_id: true,
  course_id: true,
  // วงรอบ (ถ้างานนี้อยู่ในชุดวงรอบ) — การ์ดความคืบหน้ารายวงรอบหน้า score/my-scores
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
  courses: {
    select: {
      id: true,
      status_id: true,
      department_id: true,
      course_code: true,
      name: true,
      assessment_type: true,
      departments: {
        select: {
          id: true,
          faculty_id: true,
          code: true,
          name: true,
          faculties: { select: { id: true, code: true, name: true } },
        },
      },
    },
  },
  form_versions: {
    select: {
      rubrics: {
        where: {
          is_active: true,
          rubric_criteria: { some: { is_active: true } },
        },
        select: { id: true },
        take: 1,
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
                select: { id: true, label: true },
              },
            },
          },
        },
      },
    },
  },
  assignment_targets: {
    where: { is_active: true },
    orderBy: { created_at: 'asc' },
    select: {
      id: true,
      assignment_id: true,
      target_type: true,
      student_id: true,
      group_id: true,
      students: {
        select: { student_code: true, name: true, user_id: true },
      },
      groups: {
        select: {
          name: true,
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
  assignment_matches: {
    where: {
      is_active: true,
      assignment_evaluators: { is_active: true },
      assignment_targets: { is_active: true },
    },
    orderBy: { created_at: 'asc' },
    select: {
      id: true,
      assignment_id: true,
      assignment_evaluator_id: true,
      assignment_target_id: true,
      assignment_evaluators: {
        select: {
          id: true,
          assignment_id: true,
          user_id: true,
          users: {
            select: { id: true, username: true, name: true, profile_url: true },
          },
        },
      },
      evaluation_tasks: {
        select: {
          id: true,
          is_active: true,
          assignment_match_id: true,
          started_at: true,
          completed_at: true,
          evaluation_responses: {
            where: { is_active: true, submitted_at: { not: null } },
            orderBy: { attempt_no: 'desc' },
            take: 1,
            select: {
              id: true,
              evaluation_task_id: true,
              attempt_no: true,
              started_at: true,
              submitted_at: true,
              total_score: true,
              max_score: true,
              score_percent: true,
              is_passed: true,
              evaluation_response_values: {
                where: { is_active: true },
                select: {
                  field_id: true,
                  option_id: true,
                  value_text: true,
                  value_number: true,
                  value_boolean: true,
                  value_date: true,
                  value_datetime: true,
                  evaluation_response_options: {
                    where: { is_active: true },
                    select: { option_id: true },
                  },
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

export type ScoreReportRow = Prisma.evaluation_assignmentsGetPayload<{
  select: typeof scoreReportSelect;
}>;

/** ภาคการศึกษาที่ใช้ติดป้ายให้งานประเมินตามวันเริ่ม */
export const semesterSelect = {
  name: true,
  start_date: true,
  end_date: true,
  academic_years: { select: { year: true } },
} satisfies Prisma.semestersSelect;

export type SemesterRow = Prisma.semestersGetPayload<{
  select: typeof semesterSelect;
}>;
