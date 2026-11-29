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
  extra_attempts: true,
  assignment_match_id: true,
  assignment_matches: {
    select: {
      assignment_target_id: true,
      assignment_evaluators: {
        select: {
          user_id: true,
          extended_due_at: true,
          users: {
            select: {
              name: true,
              profile_url: true,
              user_types: { select: { code: true } },
            },
          },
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
          students: {
            select: {
              student_code: true,
              name: true,
              users: {
                select: {
                  profile_url: true,
                  user_types: { select: { code: true } },
                },
              },
            },
          },
          users: {
            select: {
              username: true,
              name: true,
              profile_url: true,
              user_types: { select: { code: true } },
            },
          },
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
          closed_at: true,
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

const sortOrder = [
  { sort_order: 'asc' as const },
  { created_at: 'asc' as const },
];

/**
 * schema แบบฟอร์มของหน้า "งานประเมินของฉัน" — เฉพาะส่วนที่ client ใช้สร้างฟอร์ม
 * (versionToDraft: ช่อง ตัวเลือก validation การให้คะแนน เงื่อนไข) ไม่ส่งคอลัมน์ audit
 */
export const myFormVersionSelect = {
  id: true,
  name: true,
  description: true,
  forms: {
    select: {
      code: true,
      name: true,
      description: true,
      is_private: true,
      is_template: true,
    },
  },
  form_sections: {
    where: { is_active: true },
    orderBy: sortOrder,
    select: {
      id: true,
      label: true,
      description: true,
      form_fields: {
        where: { is_active: true },
        orderBy: sortOrder,
        select: {
          id: true,
          field_code: true,
          field_type: true,
          label: true,
          description: true,
          placeholder: true,
          default_value: true,
          is_required: true,
          is_read_only: true,
          form_field_validations: {
            where: { is_active: true },
            orderBy: { created_at: 'asc' as const },
            select: { validation_type: true, value_number: true },
          },
          form_field_scoring: {
            select: {
              is_active: true,
              scoring_type: true,
              min_score: true,
              max_score: true,
              weight: true,
              can_use_decimal: true,
            },
          },
          form_field_options: {
            where: { is_active: true },
            orderBy: sortOrder,
            select: {
              id: true,
              option_code: true,
              label: true,
              value: true,
              score: true,
            },
          },
          form_field_conditions_form_field_conditions_source_field_idToform_fields:
            {
              where: { is_active: true },
              orderBy: sortOrder,
              select: {
                target_field_id: true,
                operator: true,
                action_type: true,
                compare_value: true,
              },
            },
        },
      },
    },
  },
} satisfies Prisma.form_versionsSelect;

/** เกณฑ์แบบเลือกระดับ — ใช้เฉพาะหน้าทำแบบประเมิน (my-tasks/:id) */
export const myFormVersionRubricsSelect = {
  rubrics: {
    where: { is_active: true },
    orderBy: { created_at: 'asc' as const },
    select: {
      id: true,
      rubric_criteria: {
        where: { is_active: true },
        orderBy: sortOrder,
        select: {
          id: true,
          label: true,
          description: true,
          rubric_levels: {
            where: { is_active: true },
            orderBy: [
              { sort_order: 'asc' as const },
              { level_no: 'asc' as const },
            ],
            select: {
              id: true,
              level_no: true,
              label: true,
              description: true,
              score: true,
            },
          },
        },
      },
    },
  },
} satisfies Prisma.form_versionsSelect;
