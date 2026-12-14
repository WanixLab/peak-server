import { Prisma } from '@prisma/client';

/** สถานะของ form version ที่เผยแพร่แล้ว (ตรงกับ form-builder) */
export const PUBLISHED_VERSION_CODES = ['PUBLISHED', 'ACTIVE'];
/** เกณฑ์ที่ใช้งานได้ — ไม่รวมฉบับร่าง */
export const USABLE_RUBRIC_CODES = ['ACTIVE'];

export const publishedVersionWhere = {
  is_active: true,
  statuses: { code: { in: PUBLISHED_VERSION_CODES }, is_active: true },
} satisfies Prisma.form_versionsWhereInput;

export const usableRubricWhere = {
  is_active: true,
  statuses: { code: { in: USABLE_RUBRIC_CODES }, is_active: true },
} satisfies Prisma.rubricsWhereInput;

const criterionSelect = {
  id: true,
  label: true,
  field_id: true,
} satisfies Prisma.rubric_criteriaSelect;

export const assignmentFormOptionSelect = {
  id: true,
  name: true,
  form_versions: {
    where: publishedVersionWhere,
    orderBy: { version_no: 'desc' },
    take: 1,
    select: {
      id: true,
      form_sections: {
        where: { is_active: true },
        select: {
          form_fields: {
            where: {
              is_active: true,
              form_field_scoring: { is: { is_active: true } },
            },
            select: { id: true },
          },
        },
      },
      rubrics: {
        where: usableRubricWhere,
        orderBy: { created_at: 'asc' },
        select: {
          id: true,
          name: true,
          formula_type: true,
          scoring_mode: true,
          pass_threshold: true,
          rubric_criteria: {
            where: { is_active: true },
            orderBy: { sort_order: 'asc' },
            select: criterionSelect,
          },
        },
      },
    },
  },
} satisfies Prisma.formsSelect;

export type AssignmentFormOptionRow = Prisma.formsGetPayload<{
  select: typeof assignmentFormOptionSelect;
}>;

/** สถานะของงานประเมินที่นับว่า "ส่งแล้ว" */
export const SUBMITTED_TASK_CODES = ['SUBMITTED', 'APPROVED'];

const userTypeSelect = {
  select: { id: true, code: true, name: true },
} satisfies Prisma.user_typesDefaultArgs;

export const evaluatorAssignmentSelect = {
  id: true,
  title: true,
  description: true,
  evaluation_type: true,
  start_at: true,
  due_at: true,
  is_anonymous: true,
  can_resubmit: true,
  max_attempts: true,
  round_no: true,
  weight: true,
  evaluation_series: {
    select: {
      id: true,
      code: true,
      name: true,
      total_rounds: true,
      // วงรอบที่มีผลคะแนนแล้ว -> เปิดปุ่มดูคะแนนรวมของชุด
      evaluation_assignments: {
        where: { is_active: true },
        select: {
          _count: {
            select: { evaluation_results: { where: { is_active: true } } },
          },
        },
      },
    },
  },
  _count: {
    select: { evaluation_results: { where: { is_active: true } } },
  },
  courses: { select: { id: true, course_code: true, name: true } },
  form_versions: {
    select: { forms: { select: { id: true, name: true } } },
  },
  assignment_evaluators: {
    where: { is_active: true },
    orderBy: { created_at: 'asc' },
    select: {
      id: true,
      user_id: true,
      users: {
        select: { name: true, profile_url: true, user_types: userTypeSelect },
      },
      assignment_evaluator_criteria: {
        where: { is_active: true },
        select: {
          rubric_criteria: {
            select: {
              label: true,
              sort_order: true,
              rubrics: {
                select: {
                  id: true,
                  name: true,
                  formula_type: true,
                  scoring_mode: true,
                  pass_threshold: true,
                  _count: {
                    select: { rubric_criteria: { where: { is_active: true } } },
                  },
                },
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
      target_type: true,
      students: {
        select: {
          id: true,
          name: true,
          student_code: true,
          users: { select: { user_types: userTypeSelect } },
        },
      },
      groups: { select: { id: true, name: true } },
      users: {
        select: {
          id: true,
          name: true,
          username: true,
          user_types: userTypeSelect,
        },
      },
    },
  },
  assignment_matches: {
    where: { is_active: true },
    select: {
      assignment_evaluator_id: true,
      assignment_target_id: true,
      evaluation_tasks: {
        select: { is_active: true, statuses: { select: { code: true } } },
      },
    },
  },
} satisfies Prisma.evaluation_assignmentsSelect;

export type EvaluatorAssignmentRow = Prisma.evaluation_assignmentsGetPayload<{
  select: typeof evaluatorAssignmentSelect;
}>;

/** ผลคะแนนรายผู้ถูกประเมินของการมอบหมาย 1 งาน */
export const assignmentResultTargetSelect = {
  id: true,
  target_type: true,
  students: { select: { id: true, name: true, student_code: true } },
  groups: { select: { id: true, name: true } },
  users: { select: { id: true, name: true, username: true } },
  assignment_matches: {
    where: { is_active: true, assignment_evaluators: { is_active: true } },
    select: {
      evaluation_tasks: {
        select: { is_active: true, statuses: { select: { code: true } } },
      },
    },
  },
  evaluation_results: {
    where: { is_active: true },
    take: 1,
    select: {
      final_score: true,
      max_score: true,
      score_percent: true,
      is_passed: true,
      evaluator_count: true,
      calculated_at: true,
      evaluation_result_details: {
        where: { is_active: true },
        select: {
          score: true,
          max_score: true,
          weight: true,
          rubric_criteria: {
            select: { id: true, label: true, sort_order: true },
          },
        },
      },
    },
  },
} satisfies Prisma.assignment_targetsSelect;
