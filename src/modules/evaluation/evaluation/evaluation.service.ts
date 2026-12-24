import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { nowLocal } from '../../../common/time.util';
import { AUDIT_ACTOR_TYPE, AUDIT_EVENT } from '../../../constants';
import { PrismaService } from '../../../database/prisma.service';
import { ServiceResponse } from '../../../response';
import { ListTeamMembersDto } from '../../academic-data/group/dto/list-team-members.dto';
import { PagedTeamMembersModel } from '../../academic-data/group/entity/team-member.model';
import { findTeamMembers } from '../../academic-data/group/team-members';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';
import { AuditLogService } from '../../activity-logs/audit-log/audit-log.service';
import { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import { ListMyTasksDto } from './dto/list-my-tasks.dto';
import { ListEvaluationHistoryDto } from './dto/list-evaluation-history.dto';
import { EvaluationHistoryDetailDto } from './dto/evaluation-history-detail.dto';
import { SaveMyEvaluationResponseDto } from './dto/save-my-evaluation-response.dto';
import {
  EvaluationHistoryDetailModel,
  EvaluationHistoryModel,
  PagedHistoryPeersModel,
} from './entity/evaluation-history.model';
import {
  MyEvaluationsModel,
  PagedMyEvaluationsModel,
  MyEvaluationTaskModel,
} from './entity/my-evaluation.model';
import {
  fieldScoresOf,
  responseScoreOf,
  toEvaluationHistoryItem,
} from './mapper/evaluation-history.mapper';
import { toMyEvaluationTask } from './mapper/my-evaluation.mapper';
import { EvaluationScoringService } from './scoring/evaluation-scoring.service';
import {
  historySummarySelect,
  historyOrderBy,
  historyTaskSelect,
  historyWhere,
} from './select/evaluation-history.select';
import {
  myFormVersionRubricsSelect,
  myFormVersionSelect,
  myTaskSelect,
  myTaskWhere,
  MyTaskRow,
} from './select/my-evaluation.select';

/** สถานะของคำตอบ / งานประเมินระหว่างทำ และเมื่อส่งแล้ว */
const IN_PROGRESS_STATUS_CODE = 'IN_PROGRESS';
const SUBMITTED_STATUS_CODE = 'SUBMITTED';
/** ประเภทผู้ใช้ที่เห็นงานประเมินของทุกคน (ตรงกับ audit log) */
const SEE_ALL_USER_TYPES = new Set(['ADMIN', 'SYSTEM_MANAGER']);
/** ชนิดช่องที่ตอบด้วยตัวเลือก */
const OPTION_FIELD_TYPES = ['radio', 'dropdown', 'checkbox'];
/** การส่งคำตอบ + คิดคะแนน + สรุปผล ทำใน transaction เดียว จึงเผื่อเวลามากกว่าค่าเริ่มต้น 5 วินาที */
const SUBMIT_TRANSACTION_OPTIONS = { maxWait: 10_000, timeout: 20_000 };

/** ใช้หากลุ่ม/รายวิชาของงานประเมินหนึ่งงาน */
const taskTeamSelect = {
  assignment_matches: {
    select: {
      assignment_id: true,
      assignment_target_id: true,
      assignment_targets: { select: { group_id: true } },
      evaluation_assignments: { select: { course_id: true } },
    },
  },
} satisfies Prisma.evaluation_tasksSelect;
type TaskTeamMatch = Prisma.evaluation_tasksGetPayload<{
  select: typeof taskTeamSelect;
}>['assignment_matches'];

/** งานที่ส่งแล้วของผู้ประเมินทุกคนที่ประเมินเป้าหมายเดียวกัน */
const peersWhere = (match: {
  assignment_id: string;
  assignment_target_id: string;
}) =>
  ({
    is_active: true,
    assignment_matches: {
      is_active: true,
      assignment_id: match.assignment_id,
      assignment_target_id: match.assignment_target_id,
      assignment_evaluators: { is_active: true },
    },
    evaluation_responses: {
      some: { is_active: true, submitted_at: { not: null } },
    },
  }) satisfies Prisma.evaluation_tasksWhereInput;
// id ปิดท้ายให้ลำดับคงที่ข้ามหน้า
const peersOrderBy: Prisma.evaluation_tasksOrderByWithRelationInput[] = [
  { created_at: 'asc' },
  { id: 'asc' },
];

@Injectable()
export class EvaluationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
    private readonly scoring: EvaluationScoringService,
  ) {}

  /**
   * ประวัติการประเมินที่ส่งแล้ว (เรียงล่าสุดก่อน) + แบ่งหน้า/ค้นหา/กรอง + ตัวเลขสรุปตามตัวกรอง
   * ค่าเริ่มต้นเห็นเฉพาะของตัวเอง ผู้ดูแลระบบ (ADMIN / SYSTEM_MANAGER) ขอดูทั้งหมดได้ด้วย scope=all
   */
  async findHistory(
    query: ListEvaluationHistoryDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<EvaluationHistoryModel>> {
    const canSeeAll = await this.seesAllTasks(actor.userId);
    // ค่าเริ่มต้นเห็นเฉพาะของตัวเอง — ดูของทุกคนต้องขอ scope=all และมีสิทธิ์
    const seesAll = canSeeAll && query.scope === 'all';
    const where = historyWhere(query, seesAll ? undefined : actor.userId);

    const [rows, total_count, all] = await Promise.all([
      this.prisma.evaluation_tasks.findMany({
        where,
        select: historyTaskSelect,
        orderBy: historyOrderBy(query),
        skip: query.page * query.page_size,
        take: query.page_size,
      }),
      this.prisma.evaluation_tasks.count({ where }),
      this.prisma.evaluation_tasks.findMany({
        where,
        select: historySummarySelect,
      }),
    ]);

    const matches = all.map((row) => row.assignment_matches);
    return ServiceResponse.ok(
      {
        items: rows.map((row) => toEvaluationHistoryItem(row, actor.userId)),
        total_count,
        summary: {
          total: total_count,
          assignments: new Set(matches.map((m) => m.assignment_id)).size,
          targets: new Set(matches.map((m) => m.assignment_target_id)).size,
          evaluators: new Set(
            matches.map((m) => m.assignment_evaluators.user_id),
          ).size,
        },
        can_see_all: canSeeAll,
      },
      'Evaluation history retrieved successfully',
    );
  }

  /** ประวัติการประเมิน 1 รายการ (id = evaluation task) — หน้า evaluation/history/[id] */
  async findHistoryOne(id: string, actor: AuthUser) {
    const canSeeAll = await this.seesAllTasks(actor.userId);
    const where: Prisma.evaluation_tasksWhereInput = {
      ...historyWhere(
        {} as ListEvaluationHistoryDto,
        canSeeAll ? undefined : actor.userId,
      ),
      id,
    };
    const row = await this.prisma.evaluation_tasks.findFirst({
      where,
      select: historyTaskSelect,
    });
    if (!row) throw new NotFoundException('ไม่พบประวัติการประเมิน');
    return ServiceResponse.ok(
      toEvaluationHistoryItem(row, actor.userId),
      'Evaluation history retrieved successfully',
    );
  }

  /**
   * หน้า evaluation/history/view/:id — คำตอบของครั้งที่เลือก (ไม่ส่ง attempt = ครั้งล่าสุด),
   * ทุกครั้งที่ส่ง, คะแนนรายข้อ และผลของผู้ประเมินคนอื่นที่ประเมินเป้าหมายเดียวกัน
   */
  async findHistoryDetail(
    id: string,
    query: EvaluationHistoryDetailDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<EvaluationHistoryDetailModel>> {
    const canSeeAll = await this.seesAllTasks(actor.userId);
    const visible = historyWhere(
      {} as ListEvaluationHistoryDto,
      canSeeAll ? undefined : actor.userId,
    );
    const submitted = {
      is_active: true,
      submitted_at: { not: null },
      ...(query.attempt ? { attempt_no: query.attempt } : {}),
    };

    const [row, taskRow, allAttempts, match] = await Promise.all([
      this.prisma.evaluation_tasks.findFirst({
        where: { ...visible, id },
        select: {
          ...historyTaskSelect,
          evaluation_responses: {
            ...historyTaskSelect.evaluation_responses,
            where: submitted,
          },
        },
      }),
      this.prisma.evaluation_tasks.findFirst({
        where: { ...visible, id },
        select: {
          ...myTaskSelect,
          evaluation_responses: {
            ...myTaskSelect.evaluation_responses,
            where: submitted,
          },
        },
      }),
      this.prisma.evaluation_responses.findMany({
        where: {
          evaluation_task_id: id,
          is_active: true,
          submitted_at: { not: null },
        },
        orderBy: { attempt_no: 'asc' },
        select: historyTaskSelect.evaluation_responses.select,
      }),
      this.prisma.evaluation_tasks.findUnique({
        where: { id },
        select: {
          assignment_matches: {
            select: { assignment_id: true, assignment_target_id: true },
          },
        },
      }),
    ]);
    if (!row?.evaluation_responses.length || !taskRow || !match) {
      throw new NotFoundException('ไม่พบประวัติการประเมิน');
    }

    const peerRows = await this.prisma.evaluation_tasks.findMany({
      where: peersWhere(match.assignment_matches),
      orderBy: peersOrderBy,
      select: historyTaskSelect,
    });

    return ServiceResponse.ok(
      {
        item: toEvaluationHistoryItem(row, actor.userId),
        evaluation: await this.toMyTasksPayload([taskRow], actor.userId),
        attempts: allAttempts.map((response) => ({
          attempt_no: response.attempt_no,
          submitted_at: response.submitted_at as Date,
          score: responseScoreOf(response),
        })),
        field_scores: fieldScoresOf(
          row.evaluation_responses[0].evaluation_response_values,
        ),
        peers: peerRows.map((peer) =>
          toEvaluationHistoryItem(peer, actor.userId),
        ),
      },
      'Evaluation history detail retrieved successfully',
    );
  }

  /** ผู้ประเมินคนอื่นที่ส่งผลของเป้าหมายเดียวกัน ทีละหน้า — สิทธิ์เดียวกับหน้ารายละเอียด */
  async findHistoryPeers(
    id: string,
    query: PaginationQueryDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<PagedHistoryPeersModel>> {
    const match = await this.visibleHistoryMatch(id, actor);
    const where = { ...peersWhere(match), id: { not: id } };
    const [rows, total_count] = await Promise.all([
      this.prisma.evaluation_tasks.findMany({
        where,
        orderBy: peersOrderBy,
        skip: query.page * query.page_size,
        take: query.page_size,
        select: historyTaskSelect,
      }),
      this.prisma.evaluation_tasks.count({ where }),
    ]);
    return ServiceResponse.ok(
      {
        items: rows.map((row) => toEvaluationHistoryItem(row, actor.userId)),
        total_count,
      },
      'Evaluation peers retrieved successfully',
    );
  }

  async findHistoryTeamMembers(
    id: string,
    query: ListTeamMembersDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<PagedTeamMembersModel>> {
    return this.teamMembersOf(await this.visibleHistoryMatch(id, actor), query);
  }

  async findMyTaskTeamMembers(
    id: string,
    query: ListTeamMembersDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<PagedTeamMembersModel>> {
    const seesAll = await this.seesAllTasks(actor.userId);
    const row = await this.prisma.evaluation_tasks.findFirst({
      where: { id, ...myTaskWhere(seesAll ? undefined : actor.userId) },
      select: taskTeamSelect,
    });
    if (!row) throw new NotFoundException('Evaluation task not found');
    return this.teamMembersOf(row.assignment_matches, query);
  }

  /** คู่ประเมินของงานที่ส่งแล้วซึ่งผู้ใช้มีสิทธิ์ดูในหน้าประวัติ */
  private async visibleHistoryMatch(id: string, actor: AuthUser) {
    const canSeeAll = await this.seesAllTasks(actor.userId);
    const row = await this.prisma.evaluation_tasks.findFirst({
      where: {
        ...historyWhere(
          {} as ListEvaluationHistoryDto,
          canSeeAll ? undefined : actor.userId,
        ),
        id,
      },
      select: taskTeamSelect,
    });
    if (!row) throw new NotFoundException('ไม่พบประวัติการประเมิน');
    return row.assignment_matches;
  }

  private async teamMembersOf(
    match: TaskTeamMatch,
    query: ListTeamMembersDto,
  ): Promise<ServiceResponse<PagedTeamMembersModel>> {
    const groupId = match.assignment_targets.group_id;
    if (!groupId) throw new NotFoundException('Target is not a group');
    return ServiceResponse.ok(
      await findTeamMembers(
        this.prisma,
        groupId,
        match.evaluation_assignments.course_id,
        query,
      ),
      'Team members retrieved successfully',
    );
  }

  /**
   * งานที่ผู้ใช้ต้องประเมิน + schema ของแบบฟอร์มที่งานเหล่านั้นใช้
   * ผู้ดูแลระบบ (ADMIN / SYSTEM_MANAGER) ขอดูงานของทุกคนได้ด้วย scope=all แต่ประเมินได้เฉพาะงานของตัวเอง
   */
  async findMine(
    query: ListMyTasksDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<PagedMyEvaluationsModel>> {
    const canSeeAll = await this.seesAllTasks(actor.userId);
    // ค่าเริ่มต้นเห็นเฉพาะงานที่ตัวเองเป็นผู้ประเมิน — ดูของทุกคนต้องขอ scope=all และมีสิทธิ์
    const seesAll = canSeeAll && query.scope === 'all';
    const now = nowLocal();
    const base: Prisma.evaluation_tasksWhereInput = myTaskWhere(
      seesAll ? undefined : actor.userId,
    );
    const and: Prisma.evaluation_tasksWhereInput[] = [base];
    const assignment = (
      where: Prisma.evaluation_assignmentsWhereInput,
    ): Prisma.evaluation_tasksWhereInput => ({
      assignment_matches: { evaluation_assignments: where },
    });
    if (query.evaluation_type) {
      and.push(assignment({ evaluation_type: query.evaluation_type }));
    }
    if (query.course_id) and.push(assignment({ course_id: query.course_id }));
    if (query.target_type) {
      and.push({
        assignment_matches: {
          assignment_targets:
            query.target_type === 'group'
              ? { group_id: { not: null } }
              : { group_id: null },
        },
      });
    }
    if (query.status) and.push(myStatusWhere(query.status, now));
    const keyword = query.keyword?.trim();
    if (keyword) {
      const contains = { contains: keyword, mode: 'insensitive' as const };
      and.push({
        assignment_matches: {
          OR: [
            { evaluation_assignments: { title: contains } },
            {
              evaluation_assignments: {
                courses: {
                  OR: [{ course_code: contains }, { name: contains }],
                },
              },
            },
            {
              evaluation_assignments: {
                form_versions: { forms: { name: contains } },
              },
            },
            {
              assignment_targets: {
                students: {
                  OR: [{ name: contains }, { student_code: contains }],
                },
              },
            },
            { assignment_targets: { groups: { name: contains } } },
            { assignment_targets: { users: { name: contains } } },
          ],
        },
      });
    }
    const where: Prisma.evaluation_tasksWhereInput = { AND: and };

    const [rows, total_count, all, pending, draft, submitted, types, courses] =
      await Promise.all([
        this.myTasksPage(where, query, now),
        this.prisma.evaluation_tasks.count({ where }),
        // การ์ดสรุปและตัวเลือกของตัวกรอง — นับจากทุกงานของผู้ใช้ ไม่ขึ้นกับตัวกรอง
        this.prisma.evaluation_tasks.count({ where: base }),
        this.prisma.evaluation_tasks.count({
          where: { AND: [base, myStatusWhere('pending', now)] },
        }),
        this.prisma.evaluation_tasks.count({
          where: { AND: [base, myStatusWhere('draft', now)] },
        }),
        this.prisma.evaluation_tasks.count({
          where: { AND: [base, myStatusWhere('submitted', now)] },
        }),
        this.prisma.evaluation_assignments.findMany({
          where: {
            is_active: true,
            assignment_matches: { some: { evaluation_tasks: base } },
          },
          distinct: ['evaluation_type'],
          select: { evaluation_type: true },
        }),
        this.prisma.courses.findMany({
          where: {
            evaluation_assignments: {
              some: {
                is_active: true,
                assignment_matches: { some: { evaluation_tasks: base } },
              },
            },
          },
          select: { id: true, course_code: true, name: true },
          orderBy: { course_code: 'asc' },
        }),
      ]);

    const payload = await this.toMyTasksPayload(rows, actor.userId);
    return ServiceResponse.ok(
      {
        ...payload,
        total_count,
        summary: { all, pending, draft, submitted },
        can_see_all: canSeeAll,
        filter_options: {
          evaluation_types: types.map((row) => row.evaluation_type),
          courses: courses.map((course) => ({
            id: course.id,
            label: `${course.course_code} ${course.name}`,
          })),
        },
      },
      'My evaluations retrieved successfully',
    );
  }

  /** งานเดียว (หน้าทำแบบประเมิน) — รูปแบบเดียวกับรายการ */
  async findMineOne(
    taskId: string,
    actor: AuthUser,
  ): Promise<ServiceResponse<MyEvaluationsModel>> {
    const seesAll = await this.seesAllTasks(actor.userId);
    const row = await this.prisma.evaluation_tasks.findFirst({
      where: {
        id: taskId,
        ...myTaskWhere(seesAll ? undefined : actor.userId),
      },
      select: myTaskSelect,
    });
    if (!row) throw new NotFoundException('Evaluation task not found');
    return ServiceResponse.ok(
      await this.toMyTasksPayload([row], actor.userId),
      'My evaluation retrieved successfully',
    );
  }

  /**
   * คำตอบที่ส่งแล้วของผู้ประเมินทุกคนที่มีต่อผู้ถูกประเมิน 1 ราย (assignment_targets.id)
   * ใช้คำตอบครั้งล่าสุดที่ส่ง ไม่รวมร่าง — งานที่ไม่เปิดเผยชื่อจะไม่ส่งตัวตนผู้ประเมินออกไป
   * ผู้เรียกต้องตรวจขอบเขตการมอบหมายเอง
   */
  async submittedOfTarget(
    assignmentTargetId: string,
    anonymous: boolean,
    actor: AuthUser,
  ): Promise<MyEvaluationsModel> {
    const active = myTaskWhere();
    const submitted = { is_active: true, submitted_at: { not: null } };
    const rows = await this.prisma.evaluation_tasks.findMany({
      where: {
        ...active,
        assignment_matches: {
          ...active.assignment_matches,
          assignment_target_id: assignmentTargetId,
        },
        evaluation_responses: { some: submitted },
      },
      // ไม่เปิดเผยชื่อ: เรียงตาม id (สุ่ม) เพื่อไม่ให้เดาจากลำดับผู้ประเมินได้
      orderBy: anonymous
        ? [{ id: 'asc' }]
        : [{ created_at: 'asc' }, { id: 'asc' }],
      select: {
        ...myTaskSelect,
        evaluation_responses: {
          ...myTaskSelect.evaluation_responses,
          where: submitted,
        },
      },
    });
    const payload = await this.toMyTasksPayload(rows, actor.userId);
    if (!anonymous) return payload;
    return {
      ...payload,
      tasks: payload.tasks.map((task, index) => ({
        ...task,
        is_mine: false,
        evaluator: {
          id: '',
          name: `ผู้ประเมินคนที่ ${index + 1}`,
          profile_url: null,
          user_type_code: '',
        },
      })),
    };
  }

  /**
   * งาน 1 หน้า — เลือกคอลัมน์เรียงเอง = เรียงตามนั้น
   * ค่าเริ่มต้น: เปิดอยู่ (กำหนดส่งใกล้สุดก่อน) -> ยังไม่เปิด (เปิดก่อนขึ้นก่อน) -> ปิดแล้ว (ปิดล่าสุดก่อน)
   * Prisma เรียงแบบมีเงื่อนไขไม่ได้ จึงแบ่งเป็น 3 ช่วงแล้วต่อกันตามลำดับหน้า
   */
  private async myTasksPage(
    where: Prisma.evaluation_tasksWhereInput,
    query: ListMyTasksDto,
    now: Date,
  ): Promise<MyTaskRow[]> {
    const skip = query.page * query.page_size;
    const take = query.page_size;
    if (query.sort_field) {
      return this.prisma.evaluation_tasks.findMany({
        where,
        select: myTaskSelect,
        orderBy: myTaskOrderBy(query),
        skip,
        take,
      });
    }
    const segment = (
      when: Prisma.evaluation_assignmentsWhereInput,
      orderBy: Prisma.evaluation_assignmentsOrderByWithRelationInput,
    ) => ({
      where: {
        AND: [where, { assignment_matches: { evaluation_assignments: when } }],
      },
      orderBy: [
        { assignment_matches: { evaluation_assignments: orderBy } },
        { created_at: 'desc' as const },
      ],
    });
    const segments = [
      // เปิดอยู่: กำหนดส่งใกล้สุดก่อน
      segment(
        { start_at: { lte: now }, due_at: { gte: now } },
        { due_at: 'asc' },
      ),
      // ยังไม่เปิด: เปิดก่อนขึ้นก่อน
      segment({ start_at: { gt: now } }, { start_at: 'asc' }),
      // ปิดแล้ว: ปิดล่าสุดก่อน
      segment({ due_at: { lt: now } }, { due_at: 'desc' }),
    ];

    const rows: MyTaskRow[] = [];
    let offset = skip;
    for (const seg of segments) {
      const count = await this.prisma.evaluation_tasks.count({
        where: seg.where,
      });
      if (offset >= count) {
        offset -= count;
        continue;
      }
      rows.push(
        ...(await this.prisma.evaluation_tasks.findMany({
          ...seg,
          select: myTaskSelect,
          skip: offset,
          take: take - rows.length,
        })),
      );
      offset = 0;
      if (rows.length >= take) break;
    }
    return rows;
  }

  private async toMyTasksPayload(
    rows: MyTaskRow[],
    userId: string,
  ): Promise<MyEvaluationsModel> {
    const hidden = await this.hiddenFieldsOf(rows);
    const levelCriteria = await this.levelCriteriaOf(rows);
    const versionOf = (r: MyTaskRow) =>
      r.assignment_matches.evaluation_assignments.form_version_id;
    const versionIds = [...new Set(rows.map(versionOf))];
    // เกณฑ์แบบเลือกระดับ ส่งเฉพาะฟอร์มของงานที่ต้องเลือกระดับ
    const rubricVersionIds = new Set(
      rows.filter((r) => levelCriteria.get(r.id)?.length).map(versionOf),
    );
    return {
      tasks: rows.map((row) =>
        toMyEvaluationTask(
          row,
          hidden.get(row.id) ?? [],
          userId,
          levelCriteria.get(row.id) ?? [],
        ),
      ),
      form_versions: await this.formVersionsOf(versionIds, rubricVersionIds),
    };
  }

  /**
   * บันทึกร่าง / ส่งการประเมิน — ทำได้เฉพาะงานที่ผู้ใช้อยู่ในรายชื่อผู้ประเมิน
   * (ผู้ดูแลระบบก็เช่นกัน) ในช่วงเวลาที่เปิดประเมิน และยังไม่ได้ส่ง
   */
  async saveResponse(
    taskId: string,
    dto: SaveMyEvaluationResponseDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<MyEvaluationTaskModel>> {
    const task = await this.getMyTaskRow(taskId, actor.userId);
    const assignment = task.assignment_matches.evaluation_assignments;
    const now = nowLocal();
    if (now < assignment.start_at) {
      throw new BadRequestException('This evaluation is not open yet');
    }
    if (assignment.closed_at) {
      throw new BadRequestException('This evaluation is already closed');
    }
    const evaluatorDue =
      task.assignment_matches.assignment_evaluators.extended_due_at;
    const dueAt =
      evaluatorDue && evaluatorDue > assignment.due_at
        ? evaluatorDue
        : assignment.due_at;
    if (now > dueAt) {
      throw new BadRequestException('This evaluation is already closed');
    }
    // เช็กก่อนรอบหนึ่งเพื่อตอบเร็ว — เช็กจริงอีกครั้งใน transaction หลังล็อกงานแล้ว
    this.assertCanSave(
      assignment,
      task.extra_attempts,
      task.evaluation_responses[0],
      task._count.evaluation_responses,
    );

    const hidden = new Set(
      (await this.hiddenFieldsOf([task])).get(task.id) ?? [],
    );
    const values = await this.validateValues(
      dto,
      assignment.form_version_id,
      hidden,
    );

    const [inProgressId, submittedId] = await Promise.all([
      this.requireStatusId(IN_PROGRESS_STATUS_CODE),
      this.requireStatusId(SUBMITTED_STATUS_CODE),
    ]);
    const statusId = dto.submit ? submittedId : inProgressId;
    const created = { created_by: actor.username, created_at: now };
    const changed = { updated_by: actor.username, updated_at: now };

    const write = () =>
      this.prisma.$transaction(async (tx) => {
        // ล็อกงานไว้ กันกดส่งซ้ำ / เปิด 2 แท็บ แล้วผ่านการเช็กพร้อมกัน
        await tx.$queryRaw`
          SELECT id FROM evaluation_tasks WHERE id = ${task.id}::uuid FOR UPDATE`;
        const [current, submittedCount] = await Promise.all([
          tx.evaluation_responses.findFirst({
            where: { evaluation_task_id: task.id, is_active: true },
            orderBy: { attempt_no: 'desc' },
            select: { id: true, attempt_no: true, submitted_at: true },
          }),
          tx.evaluation_responses.count({
            where: {
              evaluation_task_id: task.id,
              is_active: true,
              submitted_at: { not: null },
            },
          }),
        ]);
        this.assertCanSave(
          assignment,
          task.extra_attempts,
          current,
          submittedCount,
        );
        // คำตอบล่าสุดส่งไปแล้ว = การบันทึกครั้งนี้คือการเริ่ม attempt ใหม่
        const draft = current && !current.submitted_at ? current : null;
        const nextAttempt = (current?.attempt_no ?? 0) + 1;

        // ฉบับร่างที่ค้างอยู่ใช้ต่อ / ไม่มีหรือส่งไปแล้ว = สร้าง attempt ใหม่ (คำตอบครั้งก่อนเก็บไว้ตามเดิม)
        const response =
          draft ??
          (await tx.evaluation_responses.create({
            data: {
              status_id: statusId,
              evaluation_task_id: task.id,
              attempt_no: nextAttempt,
              started_at: now,
              ...created,
            },
            select: { id: true },
          }));

        // แทนคำตอบเดิมทั้งชุดด้วยชุดใหม่
        await tx.evaluation_response_options.updateMany({
          where: {
            is_active: true,
            evaluation_response_values: { evaluation_response_id: response.id },
          },
          data: { is_active: false, ...changed },
        });
        await tx.evaluation_response_values.updateMany({
          where: { is_active: true, evaluation_response_id: response.id },
          data: { is_active: false, ...changed },
        });

        const valueRows =
          await tx.evaluation_response_values.createManyAndReturn({
            data: values.map((value) => ({
              evaluation_response_id: response.id,
              field_id: value.field_id,
              option_id:
                value.option_ids.length === 1 ? value.option_ids[0] : null,
              value_text: value.value_text ?? null,
              value_number: value.value_number ?? null,
              value_boolean: value.value_boolean ?? null,
              ...created,
            })),
            select: { id: true, field_id: true },
          });
        const valueIdOf = new Map(valueRows.map((v) => [v.field_id, v.id]));
        await tx.evaluation_response_options.createMany({
          data: values.flatMap((value) =>
            value.option_ids.map((option_id) => ({
              response_value_id: valueIdOf.get(value.field_id) as string,
              option_id,
              ...created,
            })),
          ),
        });

        await tx.evaluation_responses.update({
          where: { id: response.id },
          data: {
            status_id: statusId,
            submitted_at: dto.submit ? now : null,
            ...changed,
          },
          select: { id: true },
        });
        // ร่างของการส่งซ้ำไม่เปลี่ยนสถานะงาน — งานยังถือว่าส่งแล้วด้วยคำตอบครั้งก่อน
        const keepSubmitted = !dto.submit && submittedCount > 0;
        await tx.evaluation_tasks.update({
          where: { id: task.id },
          data: keepSubmitted
            ? changed
            : {
                status_id: statusId,
                started_at: task.started_at ?? now,
                completed_at: dto.submit ? now : null,
                ...changed,
              },
          select: { id: true },
        });

        // คิดคะแนนทุกครั้งเพื่อเก็บระดับที่เลือกไว้กับร่างด้วย
        // ส่งแล้ว -> สรุปผลของเป้าหมายใหม่
        const scoringActor = { username: actor.username, now };
        await this.scoring.scoreResponse(
          tx,
          task.id,
          response.id,
          scoringActor,
          {
            levelScores: dto.level_scores,
            requireAllLevels: dto.submit,
          },
        );
        if (dto.submit) {
          await this.scoring.recalculateResult(
            tx,
            assignment.id,
            task.assignment_matches.assignment_target_id,
            scoringActor,
          );
        }
      }, SUBMIT_TRANSACTION_OPTIONS);

    if (dto.submit) {
      await this.auditLog.track(
        {
          ...AUDIT_EVENT.EVALUATION_RESPONSE_SUBMITTED,
          entityId: task.id,
          description: `assignment=${assignment.title}`,
          actor: this.actorOf(actor),
        },
        write,
      );
    } else {
      await write();
    }

    const saved = await this.getMyTaskRow(taskId, actor.userId);
    return ServiceResponse.ok(
      toMyEvaluationTask(
        saved,
        (await this.hiddenFieldsOf([saved])).get(saved.id) ?? [],
        actor.userId,
        (await this.levelCriteriaOf([saved])).get(saved.id) ?? [],
      ),
      dto.submit
        ? 'Evaluation submitted successfully'
        : 'Evaluation draft saved successfully',
    );
  }

  // ==========================================================================
  // helpers
  // ==========================================================================

  /** ส่งไปแล้วและส่งซ้ำไม่ได้ / ครบจำนวนครั้งแล้ว -> บันทึกไม่ได้ */
  private assertCanSave(
    assignment: { can_resubmit: boolean; max_attempts: number },
    extraAttempts: number,
    current: { submitted_at: Date | null } | null | undefined,
    submittedCount: number,
  ) {
    if (!current?.submitted_at) return;
    // ผู้ดูแลเปิดให้แก้รายงาน (extra_attempts) เพิ่มจำนวนครั้งที่ส่งได้
    const limit =
      (assignment.can_resubmit ? assignment.max_attempts : 1) + extraAttempts;
    if (submittedCount < limit) return;
    if (!assignment.can_resubmit && extraAttempts === 0) {
      throw new BadRequestException('This evaluation was already submitted');
    }
    throw new BadRequestException(
      `This evaluation can be submitted at most ${limit} times`,
    );
  }

  private actorOf(actor: AuthUser) {
    return {
      id: actor.userId,
      name: actor.username,
      type: AUDIT_ACTOR_TYPE.USER,
    };
  }

  private async seesAllTasks(userId: string): Promise<boolean> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, is_active: true },
      select: { user_types: { select: { code: true } } },
    });
    return SEE_ALL_USER_TYPES.has(user?.user_types.code.toUpperCase() ?? '');
  }

  private async requireStatusId(code: string): Promise<string> {
    const row = await this.prisma.statuses.findFirst({
      where: { code, is_active: true },
      select: { id: true },
    });
    if (!row) {
      throw new BadRequestException(`Unknown or inactive status code: ${code}`);
    }
    return row.id;
  }

  /** งานที่ผู้ใช้คนนี้เป็นผู้ประเมิน — งานของคนอื่น (รวมกรณีผู้ดูแลระบบ) จะไม่พบ */
  private async getMyTaskRow(
    taskId: string,
    userId: string,
  ): Promise<MyTaskRow & { started_at: Date | null }> {
    const row = await this.prisma.evaluation_tasks.findFirst({
      where: { id: taskId, ...myTaskWhere(userId) },
      select: { ...myTaskSelect, started_at: true },
    });
    if (!row) throw new NotFoundException('Evaluation task not found');
    return row;
  }

  /**
   * ช่องที่ผู้ประเมินไม่ต้องตอบ (แบ่งหัวข้อ) = ช่องที่ผูกกับหัวข้อของเกณฑ์
   * แต่ไม่อยู่ในหัวข้อที่ผู้ประเมินคนนี้ได้รับ — ได้ทุกหัวข้อ = ไม่ซ่อนอะไร
   * ส่วนที่มีหัวข้อของเกณฑ์แต่ไม่มีหัวข้อของผู้ประเมินคนนี้เลย ซ่อนทั้งส่วน
   * (ช่องความคิดเห็น/หลักฐานในส่วนนั้นเป็นของผู้ประเมินเจ้าของหัวข้อ)
   */
  private async hiddenFieldsOf(
    rows: MyTaskRow[],
  ): Promise<Map<string, string[]>> {
    const mine = new Map(
      rows.map((row) => [
        row.id,
        row.assignment_matches.assignment_evaluators.assignment_evaluator_criteria.map(
          (c) => c.rubric_criteria,
        ),
      ]),
    );
    const rubricIds = [
      ...new Set(
        [...mine.values()].flatMap((criteria) =>
          criteria.map((c) => c.rubric_id),
        ),
      ),
    ];
    const allCriteria = rubricIds.length
      ? await this.prisma.rubric_criteria.findMany({
          where: {
            rubric_id: { in: rubricIds },
            is_active: true,
            field_id: { not: null },
          },
          select: {
            rubric_id: true,
            field_id: true,
            form_fields: { select: { form_section_id: true } },
          },
        })
      : [];
    const sectionIds = [
      ...new Set(
        allCriteria.flatMap((c) =>
          c.form_fields ? [c.form_fields.form_section_id] : [],
        ),
      ),
    ];
    const sectionFields = sectionIds.length
      ? await this.prisma.form_fields.findMany({
          where: { form_section_id: { in: sectionIds }, is_active: true },
          select: { id: true, form_section_id: true },
        })
      : [];

    return new Map(
      rows.map((row) => {
        const own = mine.get(row.id) ?? [];
        if (own.length === 0) return [row.id, []];
        const ownFields = new Set(own.map((c) => c.field_id));
        const hidden = allCriteria
          .filter(
            (c) =>
              c.rubric_id === own[0].rubric_id &&
              c.field_id &&
              !ownFields.has(c.field_id),
          )
          .map((c) => c.field_id as string);
        // ส่วนที่มีหัวข้อของเกณฑ์ใน rubric นี้ แต่ไม่มีหัวข้อของผู้ประเมินคนนี้เลย
        const sectionsOf = (owned: boolean) =>
          new Set(
            allCriteria
              .filter(
                (c) =>
                  c.rubric_id === own[0].rubric_id &&
                  c.field_id &&
                  c.form_fields &&
                  ownFields.has(c.field_id) === owned,
              )
              .map((c) => c.form_fields!.form_section_id),
          );
        const ownSections = sectionsOf(true);
        const otherSections = [...sectionsOf(false)].filter(
          (id) => !ownSections.has(id),
        );
        const sectionHidden = sectionFields
          .filter((f) => otherSections.includes(f.form_section_id))
          .map((f) => f.id);
        return [row.id, [...new Set([...hidden, ...sectionHidden])]];
      }),
    );
  }

  /**
   * เกณฑ์แบบ LEVEL ที่ผู้ประเมินของแต่ละงานต้องเลือกระดับ — ใช้ชุดเดียวกับการคิดคะแนน
   * (หัวข้อที่ได้รับ ถ้าไม่ได้แบ่งหัวข้อ = ทุกเกณฑ์ของ rubric แรกบน form version)
   */
  private async levelCriteriaOf(
    rows: MyTaskRow[],
  ): Promise<Map<string, string[]>> {
    const versionIds = [
      ...new Set(
        rows.map(
          (r) => r.assignment_matches.evaluation_assignments.form_version_id,
        ),
      ),
    ];
    const rubrics = await this.prisma.rubrics.findMany({
      where: { form_version_id: { in: versionIds }, is_active: true },
      orderBy: { created_at: 'asc' },
      select: {
        form_version_id: true,
        scoring_mode: true,
        rubric_criteria: { where: { is_active: true }, select: { id: true } },
      },
    });
    const firstRubricOf = new Map<string, (typeof rubrics)[number]>();
    for (const rubric of rubrics) {
      if (!firstRubricOf.has(rubric.form_version_id)) {
        firstRubricOf.set(rubric.form_version_id, rubric);
      }
    }
    return new Map(
      rows.map((row) => {
        const own =
          row.assignment_matches.assignment_evaluators.assignment_evaluator_criteria.map(
            (c) => c.rubric_criteria,
          );
        if (own.length) {
          return [
            row.id,
            own
              .filter((c) => c.rubrics.scoring_mode === 'LEVEL')
              .map((c) => c.id),
          ];
        }
        const rubric = firstRubricOf.get(
          row.assignment_matches.evaluation_assignments.form_version_id,
        );
        return [
          row.id,
          rubric?.scoring_mode === 'LEVEL'
            ? rubric.rubric_criteria.map((c) => c.id)
            : [],
        ];
      }),
    );
  }

  /**
   * schema ของแต่ละ form version ที่งานใช้ — เฉพาะส่วนที่ client ใช้ (myFormVersionSelect)
   * rubrics ส่งเฉพาะ version ใน rubricVersionIds (งานแบบเลือกระดับ) งานอื่นไม่ใช้
   */
  private async formVersionsOf(
    versionIds: string[],
    rubricVersionIds: Set<string>,
  ): Promise<object[]> {
    if (!versionIds.length) return [];
    const [versions, rubrics] = await Promise.all([
      this.prisma.form_versions.findMany({
        relationLoadStrategy: 'join',
        where: { id: { in: versionIds } },
        select: myFormVersionSelect,
      }),
      // ไม่มีงานแบบเลือกระดับ -> where ว่าง ไม่ได้แถวกลับมา
      this.prisma.form_versions.findMany({
        relationLoadStrategy: 'join',
        where: { id: { in: [...rubricVersionIds] } },
        select: { id: true, ...myFormVersionRubricsSelect },
      }),
    ]);
    const rubricsOf = new Map(rubrics.map((r) => [r.id, r.rubrics]));
    // การให้คะแนนที่ปิดไว้ = ไม่มีการให้คะแนน (แบบเดียวกับ form-builder)
    return versions.map((version) => ({
      ...version,
      ...(rubricsOf.has(version.id)
        ? { rubrics: rubricsOf.get(version.id) }
        : {}),
      form_sections: version.form_sections.map((section) => ({
        ...section,
        form_fields: section.form_fields.map(
          ({ form_field_scoring: scoring, ...field }) => ({
            ...field,
            form_field_scoring: scoring?.is_active ? scoring : null,
          }),
        ),
      })),
    }));
  }

  /** ตรวจว่าทุกช่องอยู่ในแบบฟอร์มนี้ ไม่ใช่ช่องที่ถูกซ่อน และตัวเลือกเป็นของช่องนั้น */
  private async validateValues(
    dto: SaveMyEvaluationResponseDto,
    formVersionId: string,
    hidden: Set<string>,
  ) {
    const fields = await this.prisma.form_fields.findMany({
      where: {
        is_active: true,
        form_sections: { form_version_id: formVersionId, is_active: true },
      },
      select: {
        id: true,
        field_type: true,
        form_field_options: {
          where: { is_active: true },
          select: { id: true },
        },
      },
    });
    const fieldOf = new Map(fields.map((f) => [f.id, f]));

    const seen = new Set<string>();
    return dto.values.map((value) => {
      const field = fieldOf.get(value.field_id);
      if (!field || hidden.has(value.field_id)) {
        throw new BadRequestException(
          'Answer contains a field that is not part of this evaluation',
        );
      }
      if (seen.has(value.field_id)) {
        throw new BadRequestException('Each field can be answered only once');
      }
      seen.add(value.field_id);

      const optionIds = value.option_ids ?? [];
      const allowed = new Set(field.form_field_options.map((o) => o.id));
      if (optionIds.some((id) => !allowed.has(id))) {
        throw new BadRequestException(
          'Answer contains an option that does not belong to its field',
        );
      }
      if (
        optionIds.length > 0 &&
        !OPTION_FIELD_TYPES.includes(field.field_type)
      ) {
        throw new BadRequestException(
          'Options can only be sent for choice fields',
        );
      }
      return { ...value, option_ids: optionIds };
    });
  }
}

/**
 * สถานะในหน้า "งานประเมินของฉัน": ส่งแล้ว (เคยส่ง) / กำลังประเมิน (มีร่าง) / ยังไม่เริ่ม
 * ยังไม่เริ่ม / กำลังประเมิน นับเฉพาะงานที่เปิดอยู่ตอนนี้
 * (ตรงกับหน้าแรกฝั่ง client) งานที่ยังไม่เปิด / เลยกำหนดแล้วแต่ไม่ได้ส่ง อยู่ใน "ทั้งหมด" เท่านั้น
 */
function myStatusWhere(
  status: 'pending' | 'draft' | 'submitted',
  now: Date,
): Prisma.evaluation_tasksWhereInput {
  const submitted: Prisma.evaluation_tasksWhereInput = {
    evaluation_responses: {
      some: { is_active: true, submitted_at: { not: null } },
    },
  };
  if (status === 'submitted') return submitted;
  const open: Prisma.evaluation_tasksWhereInput = {
    assignment_matches: {
      evaluation_assignments: { start_at: { lte: now }, due_at: { gte: now } },
    },
  };
  if (status === 'draft') {
    return {
      ...open,
      NOT: submitted,
      evaluation_responses: { some: { is_active: true } },
    };
  }
  return { ...open, evaluation_responses: { none: { is_active: true } } };
}

/** ลำดับงานเมื่อผู้ใช้เลือกคอลัมน์เรียงเอง (ค่าเริ่มต้นอยู่ใน myTasksPage) */
function myTaskOrderBy(
  query: ListMyTasksDto,
): Prisma.evaluation_tasksOrderByWithRelationInput[] {
  const dir = query.sort_dir;
  const by = (
    order: Prisma.evaluation_assignmentsOrderByWithRelationInput,
  ): Prisma.evaluation_tasksOrderByWithRelationInput => ({
    assignment_matches: { evaluation_assignments: order },
  });
  switch (query.sort_field) {
    case 'title':
    case 'name':
      return [by({ title: dir }), { created_at: 'desc' }];
    case 'category':
      return [by({ evaluation_type: dir }), by({ due_at: 'asc' })];
    case 'due':
      return [by({ due_at: dir }), { created_at: 'desc' }];
    default:
      return [by({ due_at: 'asc' }), { created_at: 'desc' }];
  }
}
