import { Prisma } from '@prisma/client';
import { myTargetSelect } from '../../dashboard/select/my-score.select';

/** ผู้ถูกประเมินทุกรายการของงานที่ยัง active — หน้า score/view-scores */
export const viewTargetWhere = {
  is_active: true,
  assignments: { is_active: true },
} satisfies Prisma.assignment_targetsWhereInput;

/**
 * select เดียวกับหน้า my-scores (คะแนน / ผู้ประเมิน / ผลรวม)
 * เพิ่มชื่อ-รหัสผู้ถูกประเมิน และคณะของรายวิชา (ใช้กรอง)
 */
export const viewTargetSelect = {
  ...myTargetSelect,
  students: { select: { student_code: true, name: true } },
  groups: { select: { name: true } },
  users: { select: { name: true, username: true } },
  assignments: {
    select: {
      ...myTargetSelect.assignments.select,
      courses: {
        select: {
          id: true,
          course_code: true,
          name: true,
          departments: {
            select: {
              faculties: { select: { id: true, code: true, name: true } },
            },
          },
        },
      },
    },
  },
} satisfies Prisma.assignment_targetsSelect;

export type ViewTargetRow = Prisma.assignment_targetsGetPayload<{
  select: typeof viewTargetSelect;
}>;

/** คำถามของแบบฟอร์ม + คำตอบล่าสุดที่ส่งแล้วของผู้ประเมินแต่ละคน — dialog รายละเอียด */
export const viewTargetDetailSelect = {
  id: true,
  assignments: {
    select: {
      is_anonymous: true,
      form_versions: {
        select: {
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
    },
  },
  assignment_matches: {
    where: { is_active: true, assignment_evaluators: { is_active: true } },
    select: {
      id: true,
      evaluation_tasks: {
        select: {
          is_active: true,
          evaluation_responses: {
            where: { is_active: true, submitted_at: { not: null } },
            orderBy: { attempt_no: 'desc' },
            take: 1,
            select: {
              id: true,
              attempt_no: true,
              submitted_at: true,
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
            },
          },
        },
      },
    },
  },
} satisfies Prisma.assignment_targetsSelect;

export type ViewTargetDetailRow = Prisma.assignment_targetsGetPayload<{
  select: typeof viewTargetDetailSelect;
}>;

/** ภาคเรียนทั้งหมด — ใช้หาเทอมของงานจากวันเริ่ม (งานไม่ได้ผูกกับภาคเรียนโดยตรง) */
export const semesterSelect = {
  name: true,
  start_date: true,
  end_date: true,
  academic_years: { select: { year: true } },
} satisfies Prisma.semestersSelect;

export type SemesterRow = Prisma.semestersGetPayload<{
  select: typeof semesterSelect;
}>;
