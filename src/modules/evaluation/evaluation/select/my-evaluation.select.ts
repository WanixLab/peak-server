import { Prisma } from '@prisma/client';

/**
 * งานประเมินที่ยัง active ทั้งสาย — ส่ง userId เพื่อเอาเฉพาะงานที่ผู้ใช้คนนั้นเป็นผู้ประเมิน
 * (ไม่ส่ง = ทุกงาน สำหรับผู้ดูแลระบบ)
 */
export function myTaskWhere(userId?: string) {
  return {
    is_active: true,
    assignment_matches: {
      is_active: true,
      assignment_evaluators: {
        is_active: true,
        ...(userId ? { user_id: userId } : {}),
      },
      evaluation_assignments: { is_active: true },
    },
  } satisfies Prisma.evaluation_tasksWhereInput;
}

export const myTaskSelect = {
  id: true,
  assignment_match_id: true,
  assignment_matches: {
    select: {
      assignment_target_id: true,
      assignment_evaluators: {
        select: {
          user_id: true,
          users: { select: { name: true } },
          assignment_evaluator_criteria: {
            where: { is_active: true },
            select: {
              rubric_criteria: {
                select: {
                  id: true,
                  rubric_id: true,
                  field_id: true,
                  rubrics: { select: { scoring_mode: true } },
                },
              },
            },
          },
        },
      },
      assignment_targets: {
        select: {
          target_type: true,
          students: { select: { student_code: true, name: true } },
          groups: {
            select: {
              name: true,
              group_members: {
                where: { is_active: true, users: { is_active: true } },
                select: {
                  course_id: true,
                  user_id: true,
                  position: true,
                  user_types: { select: { code: true, name: true } },
                  users: {
                    select: {
                      name: true,
                      students: { select: { student_code: true } },
                    },
                  },
                },
              },
            },
          },
        },
      },
      evaluation_assignments: {
        select: {
          id: true,
          course_id: true,
          title: true,
          evaluation_type: true,
          start_at: true,
          due_at: true,
          can_resubmit: true,
          max_attempts: true,
          form_version_id: true,
          courses: { select: { course_code: true, name: true } },
          form_versions: { select: { id: true, name: true, version_no: true } },
        },
      },
    },
  },
  evaluation_responses: {
    where: { is_active: true },
    orderBy: { attempt_no: 'desc' },
    take: 1,
    select: {
      id: true,
      attempt_no: true,
      submitted_at: true,
      created_at: true,
      updated_at: true,
      evaluation_response_values: {
        where: { is_active: true },
        select: {
          field_id: true,
          value_text: true,
          value_number: true,
          value_boolean: true,
          evaluation_response_options: {
            where: { is_active: true },
            select: { option_id: true },
          },
        },
      },
      // ระดับที่เลือกไว้ของเกณฑ์แบบ LEVEL
      evaluation_response_scores: {
        where: { is_active: true, rubric_level_id: { not: null } },
        select: { rubric_criteria_id: true, rubric_level_id: true },
      },
    },
  },
  // จำนวนครั้งที่ส่งไปแล้ว — ใช้ตรวจสิทธิ์ส่งซ้ำ (max_attempts)
  _count: {
    select: {
      evaluation_responses: {
        where: { is_active: true, submitted_at: { not: null } },
      },
    },
  },
} satisfies Prisma.evaluation_tasksSelect;

export type MyTaskRow = Prisma.evaluation_tasksGetPayload<{
  select: typeof myTaskSelect;
}>;
