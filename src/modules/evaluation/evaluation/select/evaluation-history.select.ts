import { Prisma } from '@prisma/client';
import { toLocalTime } from '../../../../common/time.util';
import { ListEvaluationHistoryDto } from '../dto/list-evaluation-history.dto';

/** ลำดับของตารางประวัติตามคอลัมน์ที่ผู้ใช้กดเรียง — ผูก created_at ไว้ท้ายให้ลำดับคงที่ข้ามหน้า */
export function historyOrderBy(
  query: ListEvaluationHistoryDto,
): Prisma.evaluation_tasksOrderByWithRelationInput[] {
  const dir = query.sort_order ?? 'desc';
  const primary: Prisma.evaluation_tasksOrderByWithRelationInput =
    query.sort_by === 'assignment_title'
      ? { assignment_matches: { evaluation_assignments: { title: dir } } }
      : query.sort_by === 'evaluator'
        ? {
            assignment_matches: {
              assignment_evaluators: { users: { name: dir } },
            },
          }
        : query.sort_by === 'evaluation_type'
          ? {
              assignment_matches: {
                evaluation_assignments: { evaluation_type: dir },
              },
            }
          : { completed_at: dir };
  return [primary, { created_at: 'desc' }];
}

/**
 * งานประเมินที่ส่งแล้ว — ส่ง userId เพื่อเอาเฉพาะงานที่ผู้ใช้คนนั้นเป็นผู้ประเมิน
 * (ไม่ส่ง = ทุกงาน สำหรับผู้ดูแลระบบ) + ตัวกรองของหน้าประวัติ
 */
export function historyWhere(
  query: ListEvaluationHistoryDto,
  userId?: string,
): Prisma.evaluation_tasksWhereInput {
  const submittedAt: Prisma.DateTimeNullableFilter = { not: null };
  if (query.from) submittedAt.gte = toLocalTime(new Date(query.from));
  if (query.to) submittedAt.lte = toLocalTime(new Date(query.to));

  const where: Prisma.evaluation_tasksWhereInput = {
    is_active: true,
    assignment_matches: {
      is_active: true,
      assignment_evaluators: {
        is_active: true,
        ...(userId ? { user_id: userId } : {}),
      },
      evaluation_assignments: {
        is_active: true,
        ...(query.evaluation_type
          ? { evaluation_type: query.evaluation_type }
          : {}),
      },
    },
    evaluation_responses: {
      some: { is_active: true, submitted_at: submittedAt },
    },
  };

  const keyword = query.keyword?.trim();
  if (keyword) {
    const contains = { contains: keyword, mode: 'insensitive' as const };
    where.AND = [
      {
        OR: [
          {
            assignment_matches: { evaluation_assignments: { title: contains } },
          },
          {
            assignment_matches: {
              evaluation_assignments: {
                courses: {
                  OR: [{ course_code: contains }, { name: contains }],
                },
              },
            },
          },
          {
            assignment_matches: {
              assignment_evaluators: { users: { name: contains } },
            },
          },
          {
            assignment_matches: {
              assignment_targets: {
                OR: [
                  {
                    students: {
                      OR: [{ name: contains }, { student_code: contains }],
                    },
                  },
                  { groups: { name: contains } },
                  { users: { name: contains } },
                ],
              },
            },
          },
        ],
      },
    ];
  }
  return where;
}

export const historyTaskSelect = {
  id: true,
  assignment_matches: {
    select: {
      assignment_id: true,
      assignment_evaluators: {
        select: {
          user_id: true,
          users: {
            select: {
              name: true,
              profile_url: true,
              user_types: { select: { code: true } },
            },
          },
        },
      },
      assignment_targets: {
        select: {
          students: { select: { student_code: true, name: true } },
          groups: { select: { name: true } },
          users: { select: { username: true, name: true } },
        },
      },
      evaluation_assignments: {
        select: {
          title: true,
          evaluation_type: true,
          courses: { select: { course_code: true, name: true } },
          form_versions: {
            select: { version_no: true, forms: { select: { name: true } } },
          },
        },
      },
    },
  },
  evaluation_responses: {
    where: { is_active: true, submitted_at: { not: null } },
    orderBy: { attempt_no: 'desc' },
    take: 1,
    select: {
      attempt_no: true,
      submitted_at: true,
      total_score: true,
      max_score: true,
      score_percent: true,
      evaluation_response_values: {
        where: { is_active: true },
        select: {
          field_id: true,
          value_number: true,
          form_fields: {
            select: {
              form_field_scoring: {
                select: { max_score: true, is_active: true },
              },
              form_field_options: {
                where: { is_active: true },
                select: { score: true },
              },
            },
          },
          evaluation_response_options: {
            where: { is_active: true },
            select: { form_field_options: { select: { score: true } } },
          },
        },
      },
    },
  },
} satisfies Prisma.evaluation_tasksSelect;

export type HistoryTaskRow = Prisma.evaluation_tasksGetPayload<{
  select: typeof historyTaskSelect;
}>;

/** ใช้นับตัวเลขสรุป (การมอบหมาย / ผู้รับการประเมิน / ผู้ประเมิน) */
export const historySummarySelect = {
  assignment_matches: {
    select: {
      assignment_id: true,
      assignment_target_id: true,
      assignment_evaluators: { select: { user_id: true } },
    },
  },
} satisfies Prisma.evaluation_tasksSelect;
