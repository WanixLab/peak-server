import { Prisma } from '@prisma/client';

/** กลุ่มที่ผู้ใช้เป็นสมาชิก — แต่ละแถวผูกกับรายวิชา (group_members.course_id) */
export function myMembershipWhere(userId: string) {
  return {
    user_id: userId,
    is_active: true,
    groups: { is_active: true },
  } satisfies Prisma.group_membersWhereInput;
}

export const myMembershipSelect = {
  group_id: true,
  course_id: true,
  groups: { select: { name: true } },
  courses: { select: { course_code: true } },
} satisfies Prisma.group_membersSelect;

export type MyMembershipRow = Prisma.group_membersGetPayload<{
  select: typeof myMembershipSelect;
}>;

/**
 * ผู้ถูกประเมินที่เป็น "ตัวฉัน" (รายคน) หรือ "กลุ่มที่ฉันอยู่" (เฉพาะงานของวิชาเดียวกับที่เป็นสมาชิก)
 * คืน null เมื่อไม่มีทั้งสองอย่าง — ไม่ต้อง query ต่อ
 */
export function myTargetWhere(
  studentId: string | null,
  memberships: MyMembershipRow[],
  userId?: string,
) {
  const or: Prisma.assignment_targetsWhereInput[] = [
    ...(studentId ? [{ target_type: 'student', student_id: studentId }] : []),
    ...(userId ? [{ target_type: 'user', user_id: userId }] : []),
    ...memberships.map((m) => ({
      target_type: 'group',
      group_id: m.group_id,
      assignments: { course_id: m.course_id },
    })),
  ];
  if (or.length === 0) return null;
  return {
    is_active: true,
    assignments: { is_active: true },
    OR: or,
  } satisfies Prisma.assignment_targetsWhereInput;
}

/** rubric ของเกณฑ์ — สูตรกับเกณฑ์ผ่านมาจาก rubric ของเกณฑ์ข้อแรก (ตาม EvaluationScoringService) */
const criterionRubricSelect = {
  id: true,
  name: true,
  formula_type: true,
  pass_threshold: true,
} satisfies Prisma.rubricsSelect;

/** เกณฑ์ของ rubric — ข้อมูลพอสำหรับหาคะแนนเต็มและคิดคะแนนคำตอบเก่าที่ยังไม่มีคะแนน */
export const rubricCriterionSelect = {
  id: true,
  label: true,
  weight: true,
  sort_order: true,
  field_id: true,
  rubrics: { select: criterionRubricSelect },
  form_fields: {
    select: {
      form_field_scoring: { select: { max_score: true, is_active: true } },
    },
  },
  rubric_levels: { where: { is_active: true }, select: { score: true } },
} satisfies Prisma.rubric_criteriaSelect;

/** คะแนนรายเกณฑ์ที่บันทึกไว้ (evaluation_response_scores / evaluation_result_details) */
const criterionScoreSelect = {
  rubric_criteria_id: true,
  // ลำดับ + rubric ของเกณฑ์ — ใช้เรียงและเลือกสูตรตอนรวมผลของเป้าหมาย
  rubric_criteria: {
    select: { sort_order: true, rubrics: { select: criterionRubricSelect } },
  },
  max_score: true,
  weight: true,
  weighted_score: true,
} satisfies Prisma.evaluation_response_scoresSelect;

export const myTargetSelect = {
  id: true,
  target_type: true,
  student_id: true,
  user_id: true,
  group_id: true,
  assignments: {
    select: {
      id: true,
      title: true,
      description: true,
      evaluation_type: true,
      start_at: true,
      due_at: true,
      is_anonymous: true,
      can_resubmit: true,
      results_released_at: true,
      max_attempts: true,
      statuses: { select: { code: true, name: true } },
      courses: { select: { id: true, course_code: true, name: true } },
      // rubric ของฟอร์ม (form-management) เรียงตามวันที่สร้าง — ตัวแรกใช้กับผู้ประเมิน
      // ที่ไม่ได้แบ่งเกณฑ์ไว้ ตรงกับที่ใช้คิดคะแนนตอนส่ง
      form_versions: {
        select: {
          rubrics: {
            where: { is_active: true },
            orderBy: { created_at: 'asc' },
            select: {
              ...criterionRubricSelect,
              rubric_criteria: {
                where: { is_active: true },
                orderBy: { sort_order: 'asc' },
                select: rubricCriterionSelect,
              },
            },
          },
        },
      },
    },
  },
  // ผลรวมที่ EvaluationScoringService คิดไว้ตอนส่ง (คำตอบเก่าอาจยังไม่มี)
  evaluation_results: {
    where: { is_active: true },
    take: 1,
    select: {
      final_score: true,
      max_score: true,
      score_percent: true,
      evaluator_count: true,
      is_passed: true,
      calculated_at: true,
      evaluation_result_details: {
        where: { is_active: true, rubric_criteria_id: { not: null } },
        select: {
          ...criterionScoreSelect,
          score: true,
        },
      },
    },
  },
  assignment_matches: {
    where: { is_active: true, assignment_evaluators: { is_active: true } },
    select: {
      id: true,
      assignment_evaluators: {
        select: {
          users: { select: { name: true } },
          // เกณฑ์ที่ผู้ประเมินคนนี้ได้รับ (อาจมาจาก rubric อื่น) — ว่าง = ทุกเกณฑ์ของ rubric แรก
          assignment_evaluator_criteria: {
            where: {
              is_active: true,
              rubric_criteria: {
                is_active: true,
                rubrics: { is_active: true },
              },
            },
            orderBy: { rubric_criteria: { sort_order: 'asc' } },
            select: { rubric_criteria: { select: rubricCriterionSelect } },
          },
        },
      },
      evaluation_tasks: {
        select: {
          is_active: true,
          statuses: { select: { code: true, name: true } },
          // คำตอบล่าสุดที่ส่งแล้ว + คะแนนที่บันทึกไว้ตอนส่ง
          evaluation_responses: {
            where: { is_active: true, submitted_at: { not: null } },
            orderBy: { attempt_no: 'desc' },
            take: 1,
            select: {
              submitted_at: true,
              total_score: true,
              max_score: true,
              score_percent: true,
              is_passed: true,
              evaluation_response_scores: {
                where: { is_active: true, rubric_criteria_id: { not: null } },
                select: { ...criterionScoreSelect, raw_score: true },
              },
              // คำตอบดิบ — ใช้คิดคะแนนเฉพาะคำตอบเก่าที่ยังไม่มีคะแนนในระบบ
              evaluation_response_values: {
                where: { is_active: true },
                select: {
                  field_id: true,
                  value_text: true,
                  value_number: true,
                  form_field_options: { select: { score: true } },
                  evaluation_response_options: {
                    where: { is_active: true },
                    select: { form_field_options: { select: { score: true } } },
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

export type MyTargetRow = Prisma.assignment_targetsGetPayload<{
  select: typeof myTargetSelect;
}>;
