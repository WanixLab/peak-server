import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { nowLocal, toLocalTime } from '../../../common/time.util';
import { PrismaService } from '../../../database/prisma.service';
import { ServiceResponse } from '../../../response';
import { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import {
  formatThaiDateTime,
  NOTIFICATION_TYPE,
} from '../../notification/notification.catalog';
import { NotificationService } from '../../notification/notification.service';
import {
  CreateScoreAppealDto,
  ExtendEvaluatorDto,
  RemindEvaluatorsDto,
  RespondScoreAppealDto,
} from './dto/lifecycle.dto';

const MY_EVALUATIONS_LINK = '/evaluation/my-evaluations';
const MY_SCORES_LINK = '/score/my-scores';
const assignmentLink = (id: string) => `/evaluation/assignment/edit/${id}`;

const submittedWhere = { is_active: true, submitted_at: { not: null } };

type TargetRow = {
  students: { name: string; student_code: string } | null;
  groups: { name: string } | null;
};
const targetNameOf = (t: TargetRow) =>
  t.students
    ? `${t.students.student_code} ${t.students.name}`
    : (t.groups?.name ?? '-');
const targetSelect = {
  students: { select: { name: true, student_code: true } },
  groups: { select: { name: true } },
} as const;

/**
 * วงจรหลังมอบหมาย: ติดตามคนค้างส่ง / เตือน / ขยายเวลา / เปิดให้แก้ /
 * ปิดรับการประเมิน (ล็อกคะแนน) / ประกาศผล / คำร้องขอทบทวนคะแนน
 */
@Injectable()
export class AssignmentLifecycleService {
  private readonly reminderHours: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationService,
    config: ConfigService,
  ) {
    this.reminderHours = config.get<number>('notification.reminderHours')!;
  }

  // ==========================================================================
  // สถานะ + ความคืบหน้า
  // ==========================================================================

  async getProgress(id: string) {
    const a = await this.prisma.evaluation_assignments.findFirst({
      where: { id, is_active: true },
      select: {
        id: true,
        title: true,
        start_at: true,
        due_at: true,
        closed_at: true,
        closed_by: true,
        results_released_at: true,
        results_released_by: true,
        assignment_evaluators: {
          where: { is_active: true },
          orderBy: { users: { name: 'asc' } },
          select: {
            id: true,
            user_id: true,
            extended_due_at: true,
            users: { select: { name: true, email: true } },
            assignment_matches: {
              where: { is_active: true },
              select: {
                assignment_targets: { select: targetSelect },
                evaluation_tasks: {
                  select: {
                    id: true,
                    is_active: true,
                    extra_attempts: true,
                    evaluation_responses: {
                      where: { is_active: true },
                      orderBy: { attempt_no: 'desc' },
                      select: { attempt_no: true, submitted_at: true },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!a) throw new NotFoundException('Evaluation assignment not found');

    const evaluators = a.assignment_evaluators.map((e) => {
      const tasks = e.assignment_matches.flatMap((m) => {
        const task = m.evaluation_tasks;
        if (!task?.is_active) return [];
        const submitted = task.evaluation_responses.filter(
          (r) => r.submitted_at,
        );
        const latest = task.evaluation_responses[0] ?? null;
        const status = submitted.length
          ? latest?.submitted_at
            ? 'submitted'
            : 'resubmitting'
          : latest
            ? 'draft'
            : 'pending';
        return [
          {
            task_id: task.id,
            target_name: targetNameOf(m.assignment_targets),
            status,
            submitted_count: submitted.length,
            last_submitted_at: submitted[0]?.submitted_at ?? null,
            extra_attempts: task.extra_attempts,
          },
        ];
      });
      const done = tasks.filter((t) => t.submitted_count > 0).length;
      return {
        assignment_evaluator_id: e.id,
        user_id: e.user_id,
        name: e.users.name,
        email: e.users.email,
        extended_due_at: e.extended_due_at,
        total: tasks.length,
        submitted: done,
        pending: tasks.length - done,
        tasks,
      };
    });
    const total = evaluators.reduce((s, e) => s + e.total, 0);
    const submitted = evaluators.reduce((s, e) => s + e.submitted, 0);
    const appealsPending = await this.prisma.score_appeals.count({
      where: { assignment_id: id, is_active: true, status: 'PENDING' },
    });
    return ServiceResponse.ok(
      {
        id: a.id,
        title: a.title,
        start_at: a.start_at,
        due_at: a.due_at,
        closed_at: a.closed_at,
        closed_by: a.closed_by,
        results_released_at: a.results_released_at,
        results_released_by: a.results_released_by,
        summary: {
          evaluators: evaluators.length,
          evaluators_pending: evaluators.filter((e) => e.pending > 0).length,
          tasks: total,
          submitted,
          pending: total - submitted,
          appeals_pending: appealsPending,
        },
        evaluators,
      },
      'Assignment progress retrieved successfully',
    );
  }

  // ==========================================================================
  // ปิดรับการประเมิน / ประกาศผล
  // ==========================================================================

  async close(id: string, actor: AuthUser) {
    const a = await this.requireAssignment(id);
    if (a.closed_at) {
      throw new ConflictException('This evaluation is already closed');
    }
    const now = nowLocal();
    await this.prisma.evaluation_assignments.update({
      where: { id },
      data: {
        closed_at: now,
        closed_by: actor.username,
        updated_by: actor.username,
        updated_at: now,
      },
    });
    return ServiceResponse.empty('Evaluation closed; scores are locked');
  }

  async reopen(id: string, actor: AuthUser) {
    const a = await this.requireAssignment(id);
    if (!a.closed_at) {
      throw new ConflictException('This evaluation is not closed');
    }
    if (a.results_released_at) {
      throw new BadRequestException(
        'Withdraw the released results before reopening the evaluation',
      );
    }
    await this.prisma.evaluation_assignments.update({
      where: { id },
      data: {
        closed_at: null,
        closed_by: null,
        updated_by: actor.username,
        updated_at: nowLocal(),
      },
    });
    return ServiceResponse.empty('Evaluation reopened');
  }

  async release(id: string, actor: AuthUser) {
    const a = await this.requireAssignment(id);
    if (!a.closed_at) {
      throw new BadRequestException(
        'Close the evaluation before releasing results',
      );
    }
    if (a.results_released_at) {
      throw new ConflictException('Results are already released');
    }
    const now = nowLocal();
    await this.prisma.evaluation_assignments.update({
      where: { id },
      data: {
        results_released_at: now,
        results_released_by: actor.username,
        updated_by: actor.username,
        updated_at: now,
      },
    });
    const targets = await this.prisma.assignment_targets.findMany({
      where: { assignment_id: id, is_active: true },
      select: { id: true },
    });
    const notified = await this.notifications.notify({
      userIds: await this.notifications.userIdsOfTargets(
        targets.map((t) => t.id),
      ),
      type: NOTIFICATION_TYPE.RESULTS_RELEASED,
      link: MY_SCORES_LINK,
      dedupeKey: `released:${id}:${now.toISOString()}`,
      data: { title: a.title, course: a.course },
    });
    return ServiceResponse.ok({ notified }, 'Results released');
  }

  async unrelease(id: string, actor: AuthUser) {
    const a = await this.requireAssignment(id);
    if (!a.results_released_at) {
      throw new ConflictException('Results are not released');
    }
    await this.prisma.evaluation_assignments.update({
      where: { id },
      data: {
        results_released_at: null,
        results_released_by: null,
        updated_by: actor.username,
        updated_at: nowLocal(),
      },
    });
    return ServiceResponse.empty('Released results withdrawn');
  }

  // ==========================================================================
  // ติดตามผู้ประเมิน
  // ==========================================================================

  /** เตือนผู้ประเมินที่ยังส่งไม่ครบ (กดจากหน้าจอ) */
  async remind(id: string, dto: RemindEvaluatorsDto) {
    const a = await this.requireAssignment(id);
    if (a.closed_at) {
      throw new BadRequestException('This evaluation is closed');
    }
    const pending = await this.pendingEvaluators(id, dto.evaluator_ids);
    const stamp = nowLocal().toISOString();
    let notified = 0;
    for (const p of pending) {
      notified += await this.notifications.notify({
        userIds: [p.user_id],
        type: NOTIFICATION_TYPE.DUE_REMINDER,
        link: MY_EVALUATIONS_LINK,
        dedupeKey: `remind:${id}:${stamp}`,
        data: {
          title: a.title,
          course: a.course,
          dueAt: formatThaiDateTime(p.due_at),
          pendingCount: p.pending,
        },
      });
    }
    return ServiceResponse.ok({ notified }, 'Reminders sent');
  }

  /**
   * เตือนอัตโนมัติ (เรียกจาก scheduler) — งานที่ยังไม่ปิด และวันครบกำหนดของผู้ประเมิน
   * (รวมที่ขยายเวลา) อยู่ภายใน NOTIFY_REMINDER_HOURS ชั่วโมงข้างหน้า
   * ส่งครั้งเดียวต่อผู้ประเมินต่อวันครบกำหนด
   */
  async remindDueSoon(): Promise<number> {
    const now = nowLocal();
    const until = new Date(now.getTime() + this.reminderHours * 3600_000);
    const assignments = await this.prisma.evaluation_assignments.findMany({
      where: {
        is_active: true,
        closed_at: null,
        start_at: { lte: now },
        OR: [
          { due_at: { gte: now, lte: until } },
          {
            assignment_evaluators: {
              some: {
                is_active: true,
                extended_due_at: { gte: now, lte: until },
              },
            },
          },
        ],
      },
      select: { id: true },
    });
    let notified = 0;
    for (const { id } of assignments) {
      const a = await this.requireAssignment(id);
      for (const p of await this.pendingEvaluators(id)) {
        if (p.due_at < now || p.due_at > until) continue;
        notified += await this.notifications.notify({
          userIds: [p.user_id],
          type: NOTIFICATION_TYPE.DUE_REMINDER,
          link: MY_EVALUATIONS_LINK,
          dedupeKey: `due-soon:${id}:${p.due_at.toISOString()}`,
          data: {
            title: a.title,
            course: a.course,
            dueAt: formatThaiDateTime(p.due_at),
            pendingCount: p.pending,
          },
        });
      }
    }
    return notified;
  }

  async extend(id: string, evaluatorId: string, dto: ExtendEvaluatorDto) {
    const a = await this.requireAssignment(id);
    if (a.closed_at) {
      throw new BadRequestException('This evaluation is closed');
    }
    const evaluator = await this.prisma.assignment_evaluators.findFirst({
      where: { id: evaluatorId, assignment_id: id, is_active: true },
      select: { id: true, user_id: true },
    });
    if (!evaluator) throw new NotFoundException('Evaluator not found');
    const extended = dto.extended_due_at
      ? toLocalTime(new Date(dto.extended_due_at))
      : null;
    if (extended && extended <= a.due_at) {
      throw new BadRequestException(
        'extended_due_at must be after the due date',
      );
    }
    await this.prisma.assignment_evaluators.update({
      where: { id: evaluatorId },
      data: { extended_due_at: extended, updated_at: nowLocal() },
    });
    if (extended) {
      await this.notifications.notify({
        userIds: [evaluator.user_id],
        type: NOTIFICATION_TYPE.EXTENSION_GRANTED,
        link: MY_EVALUATIONS_LINK,
        dedupeKey: `extended:${evaluatorId}:${extended.toISOString()}`,
        data: {
          title: a.title,
          course: a.course,
          dueAt: formatThaiDateTime(extended),
        },
      });
    }
    return ServiceResponse.ok(
      { extended_due_at: extended },
      extended ? 'Due date extended' : 'Extension removed',
    );
  }

  /** เปิดให้ผู้ประเมินแก้คำตอบที่ส่งแล้วของงานย่อย 1 รายการ (+1 ครั้ง) */
  async allowResubmit(id: string, taskId: string, actor: AuthUser) {
    const a = await this.requireAssignment(id);
    if (a.closed_at) {
      throw new BadRequestException('This evaluation is closed');
    }
    const task = await this.prisma.evaluation_tasks.findFirst({
      where: {
        id: taskId,
        is_active: true,
        assignment_matches: { assignment_id: id, is_active: true },
      },
      select: {
        id: true,
        assignment_matches: {
          select: {
            assignment_evaluators: {
              select: { user_id: true, extended_due_at: true },
            },
            assignment_targets: { select: targetSelect },
          },
        },
        _count: {
          select: { evaluation_responses: { where: submittedWhere } },
        },
      },
    });
    if (!task) throw new NotFoundException('Evaluation task not found');
    if (task._count.evaluation_responses === 0) {
      throw new BadRequestException('This task has not been submitted yet');
    }
    const now = nowLocal();
    await this.prisma.evaluation_tasks.update({
      where: { id: taskId },
      data: {
        extra_attempts: { increment: 1 },
        updated_by: actor.username,
        updated_at: now,
      },
    });
    const evaluator = task.assignment_matches.assignment_evaluators;
    const due =
      evaluator.extended_due_at && evaluator.extended_due_at > a.due_at
        ? evaluator.extended_due_at
        : a.due_at;
    await this.notifications.notify({
      userIds: [evaluator.user_id],
      type: NOTIFICATION_TYPE.RESUBMIT_ALLOWED,
      link: `${MY_EVALUATIONS_LINK}/${taskId}`,
      dedupeKey: `resubmit:${taskId}:${now.toISOString()}`,
      data: {
        title: a.title,
        course: a.course,
        targetName: targetNameOf(task.assignment_matches.assignment_targets),
        dueAt: formatThaiDateTime(due),
      },
    });
    return ServiceResponse.empty('Resubmission allowed');
  }

  // ==========================================================================
  // คำร้องขอทบทวนคะแนน
  // ==========================================================================

  /** งานของคำร้อง — ใช้ตรวจขอบเขตก่อนตอบคำร้อง */
  async assignmentIdOfAppeal(appealId: string): Promise<string> {
    const appeal = await this.prisma.score_appeals.findFirst({
      where: { id: appealId, is_active: true },
      select: { assignment_id: true },
    });
    if (!appeal) throw new NotFoundException('Score appeal not found');
    return appeal.assignment_id;
  }

  async listAppeals(id: string) {
    await this.requireAssignment(id);
    const rows = await this.prisma.score_appeals.findMany({
      where: { assignment_id: id, is_active: true },
      orderBy: [{ status: 'asc' }, { created_at: 'desc' }],
      select: appealSelect,
    });
    return ServiceResponse.ok(
      rows.map(toAppeal),
      'Score appeals retrieved successfully',
    );
  }

  async myAppeals(actor: AuthUser) {
    const rows = await this.prisma.score_appeals.findMany({
      where: { requested_by_user_id: actor.userId, is_active: true },
      orderBy: { created_at: 'desc' },
      select: appealSelect,
    });
    return ServiceResponse.ok(
      rows.map(toAppeal),
      'My score appeals retrieved successfully',
    );
  }

  async createAppeal(dto: CreateScoreAppealDto, actor: AuthUser) {
    const target = await this.prisma.assignment_targets.findFirst({
      where: { id: dto.assignment_target_id, is_active: true },
      select: { id: true, assignment_id: true, ...targetSelect },
    });
    if (!target) throw new NotFoundException('Evaluation target not found');
    const a = await this.requireAssignment(target.assignment_id);
    if (!a.results_released_at) {
      throw new BadRequestException('Results have not been released yet');
    }
    const owners = await this.notifications.userIdsOfTargets([target.id]);
    if (!owners.includes(actor.userId)) {
      throw new ForbiddenException('You can only appeal your own results');
    }
    const open = await this.prisma.score_appeals.count({
      where: {
        assignment_target_id: target.id,
        requested_by_user_id: actor.userId,
        is_active: true,
        status: 'PENDING',
      },
    });
    if (open) throw new ConflictException('You already have a pending appeal');

    const row = await this.prisma.score_appeals.create({
      data: {
        assignment_id: a.id,
        assignment_target_id: target.id,
        requested_by_user_id: actor.userId,
        reason: dto.reason.trim(),
        created_by: actor.username,
        created_at: nowLocal(),
      },
      select: appealSelect,
    });
    await this.notifications.notify({
      userIds: await this.notifications.userIdsOfUsernames([a.created_by]),
      type: NOTIFICATION_TYPE.APPEAL_SUBMITTED,
      link: assignmentLink(a.id),
      dedupeKey: `appeal:${row.id}`,
      data: {
        title: a.title,
        course: a.course,
        requester: row.users.name,
        targetName: targetNameOf(target),
        reason: row.reason,
      },
    });
    return ServiceResponse.created(toAppeal(row), 'Score appeal submitted');
  }

  async respondAppeal(
    appealId: string,
    dto: RespondScoreAppealDto,
    actor: AuthUser,
  ) {
    const appeal = await this.prisma.score_appeals.findFirst({
      where: { id: appealId, is_active: true },
      select: {
        id: true,
        status: true,
        assignment_id: true,
        requested_by_user_id: true,
      },
    });
    if (!appeal) throw new NotFoundException('Score appeal not found');
    if (appeal.status !== 'PENDING') {
      throw new ConflictException('This appeal has already been answered');
    }
    const a = await this.requireAssignment(appeal.assignment_id);
    const now = nowLocal();
    const row = await this.prisma.score_appeals.update({
      where: { id: appealId },
      data: {
        status: dto.status,
        response: dto.response.trim(),
        responded_by: actor.username,
        responded_at: now,
        updated_by: actor.username,
        updated_at: now,
      },
      select: appealSelect,
    });
    await this.notifications.notify({
      userIds: [appeal.requested_by_user_id],
      type: NOTIFICATION_TYPE.APPEAL_RESPONDED,
      link: MY_SCORES_LINK,
      dedupeKey: `appeal-responded:${appealId}`,
      data: {
        title: a.title,
        course: a.course,
        statusLabel: dto.status === 'ACCEPTED' ? 'รับพิจารณา' : 'ไม่รับพิจารณา',
        response: row.response,
      },
    });
    return ServiceResponse.ok(toAppeal(row), 'Score appeal answered');
  }

  // ==========================================================================
  // helpers
  // ==========================================================================

  private async requireAssignment(id: string) {
    const a = await this.prisma.evaluation_assignments.findFirst({
      where: { id, is_active: true },
      select: {
        id: true,
        title: true,
        due_at: true,
        closed_at: true,
        results_released_at: true,
        created_by: true,
        courses: { select: { course_code: true, name: true } },
      },
    });
    if (!a) throw new NotFoundException('Evaluation assignment not found');
    return { ...a, course: `${a.courses.course_code} ${a.courses.name}` };
  }

  /** ผู้ประเมินที่ยังส่งไม่ครบ + วันครบกำหนดที่มีผลจริง */
  private async pendingEvaluators(assignmentId: string, onlyIds?: string[]) {
    const rows = await this.prisma.assignment_evaluators.findMany({
      where: {
        assignment_id: assignmentId,
        is_active: true,
        ...(onlyIds?.length ? { id: { in: onlyIds } } : {}),
      },
      select: {
        id: true,
        user_id: true,
        extended_due_at: true,
        assignments: { select: { due_at: true } },
        assignment_matches: {
          where: {
            is_active: true,
            evaluation_tasks: {
              is_active: true,
              evaluation_responses: { none: submittedWhere },
            },
          },
          select: { id: true },
        },
      },
    });
    return rows
      .filter((r) => r.assignment_matches.length > 0)
      .map((r) => ({
        id: r.id,
        user_id: r.user_id,
        pending: r.assignment_matches.length,
        due_at:
          r.extended_due_at && r.extended_due_at > r.assignments.due_at
            ? r.extended_due_at
            : r.assignments.due_at,
      }));
  }
}

const appealSelect = {
  id: true,
  assignment_id: true,
  assignment_target_id: true,
  reason: true,
  status: true,
  response: true,
  responded_by: true,
  responded_at: true,
  created_at: true,
  users: { select: { id: true, name: true } },
  assignment_targets: { select: targetSelect },
  evaluation_assignments: { select: { title: true } },
} as const;

type AppealRow = {
  id: string;
  assignment_id: string;
  assignment_target_id: string;
  reason: string;
  status: string;
  response: string | null;
  responded_by: string | null;
  responded_at: Date | null;
  created_at: Date;
  users: { id: string; name: string };
  assignment_targets: TargetRow;
  evaluation_assignments: { title: string };
};

function toAppeal(row: AppealRow) {
  return {
    id: row.id,
    assignment_id: row.assignment_id,
    assignment_title: row.evaluation_assignments.title,
    assignment_target_id: row.assignment_target_id,
    target_name: targetNameOf(row.assignment_targets),
    requester: row.users,
    reason: row.reason,
    status: row.status,
    response: row.response,
    responded_by: row.responded_by,
    responded_at: row.responded_at,
    created_at: row.created_at,
  };
}
