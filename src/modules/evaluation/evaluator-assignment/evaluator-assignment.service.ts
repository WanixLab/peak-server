import {
  AccessScopeService,
  departmentWhere,
  type DepartmentScope,
} from '../../authentication/access/access-scope.service';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { nowLocal, toLocalTime } from '../../../common/time.util';
import { AUDIT_ACTOR_TYPE, AUDIT_EVENT } from '../../../constants';
import { PrismaService } from '../../../database/prisma.service';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';
import { ServiceResponse } from '../../../response';
import { AuditLogService } from '../../activity-logs/audit-log/audit-log.service';
import { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import { EvaluationService } from '../evaluation/evaluation.service';
import { EvaluationScoringService } from '../evaluation/scoring/evaluation-scoring.service';
import { NotificationService } from '../../notification/notification.service';
import {
  formatThaiDateTime,
  NOTIFICATION_TYPE,
} from '../../notification/notification.catalog';
import {
  AssignmentTargetInputDto,
  CreateEvaluatorAssignmentDto,
} from './dto/create-evaluator-assignment.dto';
import { ListAssignmentCandidatesDto } from './dto/list-assignment-candidates.dto';
import { ListCandidatePageDto } from './dto/list-candidate-page.dto';
import { ListEvaluatorAssignmentsDto } from './dto/list-evaluator-assignments.dto';
import { UpdateEvaluatorAssignmentDto } from './dto/update-evaluator-assignment.dto';
import {
  AssignmentCandidatesModel,
  AssignmentFormOptionModel,
  AssignmentResultRowModel,
  AssignmentTargetEvaluationsModel,
  PagedAssignmentPersonModel,
  CreatedEvaluatorAssignmentModel,
  EvaluatorAssignmentModel,
  PagedEvaluatorAssignmentModel,
  PagedEvaluatorCandidateModel,
  PagedTargetCandidateModel,
} from './entity/evaluator-assignment.model';
import {
  assignmentStateOf,
  toAssignmentFormOption,
  toAssignmentResultRow,
  toEvaluatorAssignmentModel,
} from './mapper/evaluator-assignment.mapper';
import {
  assignmentFormOptionSelect,
  assignmentResultTargetSelect,
  evaluatorAssignmentSelect,
  publishedVersionWhere,
  SUBMITTED_TASK_CODES,
  usableRubricWhere,
} from './select/evaluator-assignment.select';

/** สถานะที่บันทึกลง DB — ช่วงเวลา (scheduled/active/closed) คำนวณจาก start_at/due_at */
const ASSIGNMENT_STATUS_CODE = 'ACTIVE';
const TASK_STATUS_CODE = 'PENDING';

// คิดผลสรุปใหม่ทุกเป้าหมายในธุรกรรมเดียว — นานกว่าค่าเริ่มต้น 5 วินาที
const RECALCULATE_TRANSACTION_OPTIONS = { maxWait: 10_000, timeout: 60_000 };

@Injectable()
export class EvaluatorAssignmentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
    private readonly scoring: EvaluationScoringService,
    private readonly notifications: NotificationService,
    private readonly access: AccessScopeService,
    private readonly evaluations: EvaluationService,
  ) {}

  /** รายการการมอบหมายที่ active เท่านั้น เรียงล่าสุดขึ้นก่อน + แบ่งหน้า/ค้นหา/กรองตามรายวิชา */
  async findAll(
    query: ListEvaluatorAssignmentsDto,
    scopeWhere: Prisma.evaluation_assignmentsWhereInput = {},
  ): Promise<ServiceResponse<PagedEvaluatorAssignmentModel>> {
    // ตัวเลขสรุปก็นับเฉพาะงานในขอบเขต
    const base: Prisma.evaluation_assignmentsWhereInput = {
      is_active: true,
      ...scopeWhere,
    };
    const and: Prisma.evaluation_assignmentsWhereInput[] = [base];
    if (query.course_id) and.push({ course_id: query.course_id });
    if (query.evaluation_type)
      and.push({ evaluation_type: query.evaluation_type });
    const now = nowLocal();
    if (query.status) and.push(statusWhere(query.status, now));
    const keyword = query.keyword?.trim();
    if (keyword) {
      const contains = { contains: keyword, mode: 'insensitive' as const };
      and.push({
        OR: [
          { title: contains },
          { courses: { OR: [{ course_code: contains }, { name: contains }] } },
          { form_versions: { forms: { name: contains } } },
        ],
      });
    }
    const where: Prisma.evaluation_assignmentsWhereInput = { AND: and };
    const skip = query.page * query.page_size;

    // ความคืบหน้าเป็นค่าที่คำนวณจากงานประเมิน — เรียงจาก id + สถานะงาน (เบา) แล้วค่อยดึงรายละเอียดเฉพาะหน้านี้
    const pageRows = async () => {
      if (!query.sort_field || query.sort_field === 'due_default') {
        // ค่าเริ่มต้น "ใกล้ครบกำหนด": งานที่ยังไม่ปิดก่อน (ครบกำหนดใกล้สุดก่อน) แล้วจึงงานที่ปิดแล้ว (ปิดล่าสุดก่อน)
        const openWhere = { AND: [where, { due_at: { gte: now } }] };
        const openCount = await this.prisma.evaluation_assignments.count({
          where: openWhere,
        });
        const openRows =
          skip < openCount
            ? await this.prisma.evaluation_assignments.findMany({
                where: openWhere,
                select: evaluatorAssignmentSelect,
                orderBy: [{ due_at: 'asc' }],
                skip,
                take: query.page_size,
              })
            : [];
        const remaining = query.page_size - openRows.length;
        if (remaining <= 0) return openRows;
        const closedRows = await this.prisma.evaluation_assignments.findMany({
          where: { AND: [where, { due_at: { lt: now } }] },
          select: evaluatorAssignmentSelect,
          orderBy: [{ due_at: 'desc' }],
          skip: Math.max(0, skip - openCount),
          take: remaining,
        });
        return [...openRows, ...closedRows];
      }
      if (query.sort_field !== 'progress') {
        return this.prisma.evaluation_assignments.findMany({
          where,
          select: evaluatorAssignmentSelect,
          orderBy: assignmentOrderBy(query),
          skip,
          take: query.page_size,
        });
      }
      const light = await this.prisma.evaluation_assignments.findMany({
        where,
        select: {
          id: true,
          assignment_matches: {
            where: { is_active: true },
            select: {
              evaluation_tasks: {
                select: {
                  is_active: true,
                  statuses: { select: { code: true } },
                },
              },
            },
          },
        },
      });
      const ratio = (row: (typeof light)[number]) => {
        const tasks = row.assignment_matches
          .flatMap((m) => m.evaluation_tasks)
          .filter((t): t is NonNullable<typeof t> => t !== null && t.is_active);
        return tasks.length
          ? tasks.filter((t) => SUBMITTED_TASK_CODES.includes(t.statuses.code))
              .length / tasks.length
          : 0;
      };
      const dir = query.sort_dir === 'desc' ? -1 : 1;
      const ids = light
        .sort((a, b) => (ratio(a) - ratio(b)) * dir)
        .slice(skip, skip + query.page_size)
        .map((row) => row.id);
      const rows = await this.prisma.evaluation_assignments.findMany({
        where: { id: { in: ids } },
        select: evaluatorAssignmentSelect,
      });
      return ids
        .map((id) => rows.find((row) => row.id === id)!)
        .filter(Boolean);
    };

    const taskBase: Prisma.evaluation_tasksWhereInput = {
      is_active: true,
      assignment_matches: { is_active: true, evaluation_assignments: base },
    };
    const [rows, total_count, total, active, totalTasks, submitted] =
      await Promise.all([
        pageRows(),
        this.prisma.evaluation_assignments.count({ where }),
        // ตัวเลขสรุป — นับทุกการมอบหมาย ไม่ขึ้นกับตัวกรอง
        this.prisma.evaluation_assignments.count({ where: base }),
        this.prisma.evaluation_assignments.count({
          where: { AND: [base, statusWhere('active', now)] },
        }),
        this.prisma.evaluation_tasks.count({ where: taskBase }),
        this.prisma.evaluation_tasks.count({
          where: {
            ...taskBase,
            statuses: { code: { in: SUBMITTED_TASK_CODES } },
          },
        }),
      ]);

    return ServiceResponse.ok(
      {
        items: rows.map(toEvaluatorAssignmentModel),
        total_count,
        summary: { total, active, total_tasks: totalTasks, submitted },
      },
      'Evaluation assignments retrieved successfully',
    );
  }

  /** แบบฟอร์มที่มีเวอร์ชันเผยแพร่แล้ว พร้อมเกณฑ์ที่ใช้งานได้ของเวอร์ชันนั้น */
  async findOptions(): Promise<ServiceResponse<AssignmentFormOptionModel[]>> {
    const rows = await this.prisma.forms.findMany({
      where: {
        is_active: true,
        is_template: false,
        form_versions: { some: publishedVersionWhere },
      },
      orderBy: { name: 'asc' },
      select: assignmentFormOptionSelect,
    });

    const forms = rows
      .map(toAssignmentFormOption)
      .filter((form): form is AssignmentFormOptionModel => form !== null);

    return ServiceResponse.ok(
      forms,
      'Assignment options retrieved successfully',
    );
  }

  /** ผู้ประเมิน = ผู้ใช้ที่ active ทั้งหมด, ผู้ถูกประเมิน = นิสิต/กลุ่มของรายวิชา */
  /** ผู้ประเมินที่เลือกได้ (ผู้ใช้ที่ใช้งานอยู่) แบบแบ่งหน้า */
  async findEvaluatorCandidates(
    query: ListCandidatePageDto,
    scope: DepartmentScope,
  ): Promise<ServiceResponse<PagedEvaluatorCandidateModel>> {
    await this.ensureCourseExists(query.course_id);
    const keyword = query.keyword?.trim();
    const selected = query.selected ?? [];
    const where: Prisma.UserWhereInput = {
      ...this.personInScope(scope),
      ...(keyword
        ? {
            OR: [
              { name: { contains: keyword, mode: 'insensitive' } },
              { username: { contains: keyword, mode: 'insensitive' } },
              { email: { contains: keyword, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(query.user_type_id ? { user_type_id: query.user_type_id } : {}),
      ...(query.selection === 'only' ? { id: { in: selected } } : {}),
      ...(query.selection === 'exclude' && selected.length
        ? { id: { notIn: selected } }
        : {}),
    };
    const [items, total_count] = await Promise.all([
      this.prisma.user.findMany({
        where,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        skip: query.page * query.page_size,
        take: query.page_size,
        select: {
          id: true,
          name: true,
          profile_url: true,
          user_types: { select: { id: true, code: true, name: true } },
        },
      }),
      this.prisma.user.count({ where }),
    ]);
    return ServiceResponse.ok(
      {
        items: items.map(({ user_types, ...user }) => ({
          ...user,
          user_type: user_types,
        })),
        total_count,
      },
      'Evaluator candidates retrieved successfully',
    );
  }

  /**
   * ผู้ถูกประเมินของรายวิชา แบบแบ่งหน้า: กลุ่มก่อน แล้วผู้ใช้ทุกคนในรายวิชา
   * ผู้ใช้ที่มีข้อมูลนิสิตเป็น `student:<students.id>` คนอื่นเป็น `user:<users.id>`
   */
  async findTargetCandidates(
    query: ListCandidatePageDto,
    scope: DepartmentScope,
  ): Promise<ServiceResponse<PagedTargetCandidateModel>> {
    await this.ensureCourseExists(query.course_id);
    const keyword = query.keyword?.trim();
    const contains = keyword
      ? { contains: keyword, mode: 'insensitive' as const }
      : undefined;
    const selected = query.selected ?? [];
    const idsOf = (type: string) =>
      selected
        .filter((key) => key.startsWith(`${type}:`))
        .map((key) => key.slice(type.length + 1));
    const inCourse = {
      group_members: { some: { course_id: query.course_id, is_active: true } },
    };
    const activeStudent = { is_active: true };

    const groupWhere: Prisma.groupsWhereInput = {
      is_active: true,
      ...inCourse,
      ...(contains ? { name: contains } : {}),
      ...(query.selection === 'only'
        ? { id: { in: idsOf('group') } }
        : query.selection === 'exclude' && idsOf('group').length
          ? { id: { notIn: idsOf('group') } }
          : {}),
    };
    // key ที่เลือกของผู้ใช้: นิสิตอ้างด้วย students.id คนอื่นอ้างด้วย users.id
    const pickedUser: Prisma.UserWhereInput = {
      OR: [
        { id: { in: idsOf('user') } },
        {
          students: { is: { ...activeStudent, id: { in: idsOf('student') } } },
        },
      ],
    };
    const userWhere: Prisma.UserWhereInput = {
      AND: [
        // ทุกคนตามขอบเขตกลุ่มสิทธิ์ — ไม่ต้องอยู่ในกลุ่มของรายวิชา
        this.personInScope(scope),
        query.user_type_id ? { user_type_id: query.user_type_id } : {},
        query.type === 'student' ? { students: { is: activeStudent } } : {},
        query.type === 'user'
          ? { NOT: { students: { is: activeStudent } } }
          : {},
        contains
          ? {
              OR: [
                { name: contains },
                { username: contains },
                {
                  students: {
                    is: { ...activeStudent, student_code: contains },
                  },
                },
              ],
            }
          : {},
        query.selection === 'only' ? pickedUser : {},
        query.selection === 'exclude' && selected.length
          ? { NOT: pickedUser }
          : {},
      ],
    };
    const skipGroups =
      query.type === 'student' || query.type === 'user' || !!query.user_type_id;
    const [groupCount, userCount] = await Promise.all([
      query.type === 'group' || !skipGroups
        ? this.prisma.groups.count({ where: groupWhere })
        : 0,
      query.type === 'group' ? 0 : this.prisma.user.count({ where: userWhere }),
    ]);

    // กลุ่มมาก่อนผู้ใช้: หน้าที่คร่อมสองตารางจะดึงต่อกัน
    const offset = query.page * query.page_size;
    const groupTake = Math.max(
      0,
      Math.min(query.page_size, groupCount - offset),
    );
    const userSkip = Math.max(0, offset - groupCount);
    const userTake = query.page_size - groupTake;
    const [groups, users] = await Promise.all([
      groupTake
        ? this.prisma.groups.findMany({
            where: groupWhere,
            orderBy: [{ name: 'asc' }, { id: 'asc' }],
            skip: offset,
            take: groupTake,
            select: { id: true, name: true },
          })
        : Promise.resolve([] as { id: string; name: string }[]),
      this.prisma.user.findMany({
        where: userWhere,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        skip: userSkip,
        take: userCount ? userTake : 0,
        select: {
          id: true,
          name: true,
          username: true,
          profile_url: true,
          user_types: { select: { id: true, code: true, name: true } },
        },
      }),
    ]);
    // ผู้ใช้หนึ่งคนมีแถว students ที่ปิดใช้งานค้างได้หลายแถว (unique เฉพาะแถว active)
    // ถ้า select ผ่าน relation 1:1 Prisma จะคืนผู้ใช้ซ้ำตามจำนวนแถว จึงดึงนิสิตที่ active แยก
    const activeStudents = users.length
      ? await this.prisma.students.findMany({
          where: { user_id: { in: users.map((u) => u.id) }, is_active: true },
          select: { id: true, user_id: true, student_code: true },
        })
      : [];
    const studentOf = new Map(activeStudents.map((s) => [s.user_id, s]));
    return ServiceResponse.ok(
      {
        items: [
          ...groups.map((g) => ({
            type: 'group',
            id: g.id,
            name: g.name,
            code: null,
            user_type: null,
          })),
          ...users.map((u) => {
            const student = studentOf.get(u.id);
            return student
              ? {
                  type: 'student',
                  id: student.id,
                  name: u.name,
                  profile_url: u.profile_url,
                  code: student.student_code,
                  user_type: u.user_types,
                }
              : {
                  type: 'user',
                  id: u.id,
                  name: u.name,
                  profile_url: u.profile_url,
                  code: u.username,
                  user_type: u.user_types,
                };
          }),
        ],
        total_count: groupCount + userCount,
      },
      'Target candidates retrieved successfully',
    );
  }

  async findCandidates(
    query: ListAssignmentCandidatesDto,
    scope: DepartmentScope,
  ): Promise<ServiceResponse<AssignmentCandidatesModel>> {
    await this.ensureCourseExists(query.course_id);
    const inCourse = {
      group_members: {
        some: { course_id: query.course_id, is_active: true },
      },
    };

    const [users, students, groups] = await Promise.all([
      this.prisma.user.findMany({
        where: this.personInScope(scope),
        orderBy: { name: 'asc' },
        select: { id: true, name: true, profile_url: true },
      }),
      this.prisma.students.findMany({
        where: this.studentInScope(scope),
        orderBy: { student_code: 'asc' },
        select: { id: true, name: true, student_code: true },
      }),
      this.prisma.groups.findMany({
        where: { is_active: true, ...inCourse },
        orderBy: { name: 'asc' },
        select: { id: true, name: true },
      }),
    ]);

    return ServiceResponse.ok(
      {
        evaluators: users,
        targets: [
          ...groups.map((g) => ({
            type: 'group',
            id: g.id,
            name: g.name,
            code: null,
          })),
          ...students.map((s) => ({
            type: 'student',
            id: s.id,
            name: s.name,
            code: s.student_code,
          })),
        ],
      },
      'Assignment candidates retrieved successfully',
    );
  }

  /**
   * สร้างการมอบหมาย + งานประเมิน (ผู้ประเมิน × ผู้ถูกประเมิน) ในธุรกรรมเดียว
   *
   * evaluation_assignments ไม่มีคอลัมน์ rubric_id จึงบันทึกเกณฑ์ที่เลือกผ่าน
   * assignment_evaluator_criteria เสมอ — ไม่แบ่งหัวข้อ = ทุกคนได้ครบทุกหัวข้อ
   */
  async create(
    dto: CreateEvaluatorAssignmentDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<CreatedEvaluatorAssignmentModel>> {
    const {
      title,
      startAt,
      dueAt,
      canResubmit,
      maxAttempts,
      targets,
      criteriaByEvaluator,
    } = await this.prepare(dto, actor);
    const series = await this.resolveSeriesLink(dto);

    const [assignmentStatusId, taskStatusId] = await Promise.all([
      this.requireStatusId(ASSIGNMENT_STATUS_CODE),
      this.requireStatusId(TASK_STATUS_CODE),
    ]);
    const audit = { created_by: actor.username, created_at: nowLocal() };
    const taskCount = dto.evaluator_user_ids.length * targets.length;

    const created = await this.auditLog.track(
      {
        ...AUDIT_EVENT.EVALUATION_ASSIGNMENT_CREATED,
        description: `title=${title} tasks=${taskCount}`,
        actor: this.actorOf(actor),
      },
      () =>
        this.prisma.$transaction(async (tx) => {
          const assignment = await tx.evaluation_assignments.create({
            data: {
              status_id: assignmentStatusId,
              form_version_id: dto.form_version_id,
              course_id: dto.course_id,
              title,
              description: dto.description?.trim() || null,
              evaluation_type: dto.evaluation_type,
              start_at: startAt,
              due_at: dueAt,
              is_anonymous: dto.is_anonymous ?? false,
              can_resubmit: canResubmit,
              max_attempts: maxAttempts,
              ...series,
              ...audit,
            },
            select: { id: true },
          });

          const evaluators = await tx.assignment_evaluators.createManyAndReturn(
            {
              data: dto.evaluator_user_ids.map((user_id) => ({
                assignment_id: assignment.id,
                user_id,
                ...audit,
              })),
              select: { id: true, user_id: true },
            },
          );

          const targetRows = await tx.assignment_targets.createManyAndReturn({
            data: targets.map((target) => ({
              assignment_id: assignment.id,
              target_type: target.type,
              student_id: target.type === 'student' ? target.id : null,
              group_id: target.type === 'group' ? target.id : null,
              user_id: target.type === 'user' ? target.id : null,
              ...audit,
            })),
            select: { id: true },
          });

          await tx.assignment_evaluator_criteria.createMany({
            data: evaluators.flatMap((evaluator) =>
              (criteriaByEvaluator.get(evaluator.user_id) ?? []).map(
                (rubric_criteria_id) => ({
                  assignment_evaluator_id: evaluator.id,
                  rubric_criteria_id,
                  ...audit,
                }),
              ),
            ),
          });

          const matches = await tx.assignment_matches.createManyAndReturn({
            data: evaluators.flatMap((evaluator) =>
              targetRows.map((target) => ({
                assignment_id: assignment.id,
                assignment_evaluator_id: evaluator.id,
                assignment_target_id: target.id,
                ...audit,
              })),
            ),
            select: { id: true },
          });

          await tx.evaluation_tasks.createMany({
            data: matches.map((match) => ({
              status_id: taskStatusId,
              assignment_match_id: match.id,
              ...audit,
            })),
          });

          return assignment;
        }),
      (result) => result.id,
    );

    await this.notifyAssigned(created.id);

    return ServiceResponse.created(
      {
        id: created.id,
        title,
        status: assignmentStateOf(startAt, dueAt),
        task_count: taskCount,
      },
      'Evaluation assignment created successfully',
    );
  }

  /** แจ้งผู้ประเมินทุกคนว่าได้รับมอบหมายงานใหม่ (ไม่ทำให้การสร้างงานล้มเหลว) */
  private async notifyAssigned(assignmentId: string) {
    try {
      const a = await this.prisma.evaluation_assignments.findUniqueOrThrow({
        where: { id: assignmentId },
        select: {
          title: true,
          start_at: true,
          due_at: true,
          courses: { select: { course_code: true, name: true } },
          assignment_evaluators: {
            where: { is_active: true },
            select: { user_id: true },
          },
        },
      });
      await this.notifications.notify({
        userIds: a.assignment_evaluators.map((e) => e.user_id),
        type: NOTIFICATION_TYPE.ASSIGNMENT_ASSIGNED,
        link: '/evaluation/my-evaluations',
        dedupeKey: `assigned:${assignmentId}`,
        data: {
          title: a.title,
          course: `${a.courses.course_code} ${a.courses.name}`,
          startAt: formatThaiDateTime(a.start_at),
          dueAt: formatThaiDateTime(a.due_at),
        },
      });
    } catch {
      // การแจ้งเตือนล้มเหลวไม่กระทบการสร้างงาน
    }
  }

  async findOne(
    id: string,
  ): Promise<ServiceResponse<EvaluatorAssignmentModel>> {
    return ServiceResponse.ok(
      await this.getModel(id),
      'Evaluation assignment retrieved successfully',
    );
  }

  /** ผู้ประเมินของการมอบหมาย ทีละหน้า */
  async findEvaluators(
    id: string,
    query: PaginationQueryDto,
  ): Promise<ServiceResponse<PagedAssignmentPersonModel>> {
    const keyword = query.keyword?.trim();
    const contains = { contains: keyword, mode: 'insensitive' as const };
    const where: Prisma.assignment_evaluatorsWhereInput = {
      assignment_id: id,
      is_active: true,
      ...(keyword
        ? { users: { OR: [{ name: contains }, { username: contains }] } }
        : {}),
    };
    const [rows, total_count] = await Promise.all([
      this.prisma.assignment_evaluators.findMany({
        where,
        // id ปิดท้ายให้ลำดับคงที่ข้ามหน้า (สร้างพร้อมกันได้เวลาเดียวกัน)
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
        skip: query.page * query.page_size,
        take: query.page_size,
        select: {
          user_id: true,
          users: {
            select: {
              name: true,
              username: true,
              profile_url: true,
              user_types: { select: { code: true } },
            },
          },
        },
      }),
      this.prisma.assignment_evaluators.count({ where }),
    ]);
    return ServiceResponse.ok(
      {
        items: rows.map(({ user_id, users }) => ({
          id: user_id,
          type: 'user' as const,
          name: users.name,
          code: users.username,
          profile_url: users.profile_url || null,
          user_type_code: users.user_types.code,
        })),
        total_count,
      },
      'Assignment evaluators retrieved successfully',
    );
  }

  /** ผู้ถูกประเมินของการมอบหมาย ทีละหน้า */
  async findTargets(
    id: string,
    query: PaginationQueryDto,
  ): Promise<ServiceResponse<PagedAssignmentPersonModel>> {
    const keyword = query.keyword?.trim();
    const contains = { contains: keyword, mode: 'insensitive' as const };
    const where: Prisma.assignment_targetsWhereInput = {
      assignment_id: id,
      is_active: true,
      ...(keyword
        ? {
            OR: [
              {
                students: {
                  OR: [{ name: contains }, { student_code: contains }],
                },
              },
              { users: { OR: [{ name: contains }, { username: contains }] } },
              { groups: { name: contains } },
            ],
          }
        : {}),
    };
    const account = {
      profile_url: true,
      user_types: { select: { code: true } },
    } satisfies Prisma.UserSelect;
    const [rows, total_count] = await Promise.all([
      this.prisma.assignment_targets.findMany({
        where,
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
        skip: query.page * query.page_size,
        take: query.page_size,
        select: {
          id: true,
          students: {
            select: {
              id: true,
              name: true,
              student_code: true,
              users: { select: account },
            },
          },
          users: {
            select: { id: true, name: true, username: true, ...account },
          },
          groups: { select: { id: true, name: true } },
        },
      }),
      this.prisma.assignment_targets.count({ where }),
    ]);
    return ServiceResponse.ok(
      {
        items: rows.map(({ id: rowId, students, users, groups }) => {
          const user = students?.users ?? users;
          return {
            id: students?.id ?? users?.id ?? groups?.id ?? rowId,
            type: students
              ? ('student' as const)
              : users
                ? ('user' as const)
                : ('group' as const),
            name: students?.name ?? users?.name ?? groups?.name ?? '-',
            code: students?.student_code ?? users?.username ?? null,
            profile_url: user?.profile_url || null,
            user_type_code: user?.user_types.code ?? null,
          };
        }),
        total_count,
      },
      'Assignment targets retrieved successfully',
    );
  }

  /** ผลคะแนนของการมอบหมาย 1 งาน รายผู้ถูกประเมิน (จาก evaluation_results) */
  async findResults(
    id: string,
  ): Promise<ServiceResponse<AssignmentResultRowModel[]>> {
    const exists = await this.prisma.evaluation_assignments.findFirst({
      where: { id, is_active: true },
      select: { id: true },
    });
    if (!exists) {
      throw new NotFoundException('Evaluation assignment not found');
    }
    const targets = await this.prisma.assignment_targets.findMany({
      where: { assignment_id: id, is_active: true },
      orderBy: { created_at: 'asc' },
      select: assignmentResultTargetSelect,
    });
    return ServiceResponse.ok(
      targets.map(toAssignmentResultRow),
      'Evaluation results retrieved successfully',
    );
  }

  /**
   * ผลของผู้ถูกประเมิน 1 ราย พร้อมคำตอบและความคิดเห็นของผู้ประเมินทุกคนที่ส่งแล้ว
   * targetId = students.id / groups.id / users.id (ค่าเดียวกับ target.id ของ findResults)
   */
  async findTargetEvaluations(
    id: string,
    targetId: string,
    actor: AuthUser,
  ): Promise<ServiceResponse<AssignmentTargetEvaluationsModel>> {
    const [assignment, row] = await Promise.all([
      this.prisma.evaluation_assignments.findFirst({
        where: { id, is_active: true },
        select: { is_anonymous: true },
      }),
      this.prisma.assignment_targets.findFirst({
        where: {
          assignment_id: id,
          is_active: true,
          OR: [
            { student_id: targetId },
            { group_id: targetId },
            { user_id: targetId },
          ],
        },
        select: assignmentResultTargetSelect,
      }),
    ]);
    if (!assignment || !row) {
      throw new NotFoundException('Assignment target not found');
    }
    const { is_anonymous } = assignment;
    return ServiceResponse.ok(
      {
        ...toAssignmentResultRow(row),
        is_anonymous,
        evaluations: await this.evaluations.submittedOfTarget(
          row.id,
          is_anonymous,
          actor,
        ),
      },
      'Target evaluations retrieved successfully',
    );
  }

  /**
   * แก้ไขการมอบหมาย — คู่ผู้ประเมิน × ผู้ถูกประเมินที่ยังอยู่จะเก็บงานประเมินเดิมไว้
   * (ความคืบหน้าไม่หาย) ส่วนคู่ที่ถูกนำออกจะปิดงาน และคู่ใหม่จะสร้างงานใหม่
   */
  async update(
    id: string,
    dto: UpdateEvaluatorAssignmentDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<EvaluatorAssignmentModel>> {
    const current = await this.prisma.evaluation_assignments.findFirst({
      where: { id, is_active: true },
      select: {
        closed_at: true,
        series_id: true,
        round_no: true,
        weight: true,
        start_at: true,
        course_id: true,
        evaluation_type: true,
        form_version_id: true,
        assignment_evaluators: {
          where: { is_active: true },
          select: {
            id: true,
            user_id: true,
            assignment_evaluator_criteria: {
              where: { is_active: true },
              select: {
                rubric_criteria_id: true,
                rubric_criteria: { select: { rubric_id: true } },
              },
            },
          },
        },
        assignment_matches: {
          where: { is_active: true },
          select: {
            evaluation_tasks: {
              select: {
                is_active: true,
                statuses: { select: { code: true } },
                evaluation_responses: {
                  where: { is_active: true, submitted_at: { not: null } },
                  select: { attempt_no: true },
                },
              },
            },
          },
        },
        assignment_targets: {
          where: { is_active: true },
          select: {
            id: true,
            target_type: true,
            student_id: true,
            group_id: true,
            user_id: true,
          },
        },
      },
    });
    if (!current) {
      throw new NotFoundException('Evaluation assignment not found');
    }
    if (current.closed_at) {
      throw new BadRequestException(
        'This evaluation is closed; reopen it before editing',
      );
    }

    const {
      title,
      startAt,
      dueAt,
      canResubmit,
      maxAttempts,
      targets,
      criteriaByEvaluator,
    } = await this.prepare(dto, actor);
    this.assertEditable(current, dto, {
      startAt,
      maxAttempts,
      criteriaByEvaluator,
    });
    const series = await this.resolveSeriesLink(dto, id, current);
    const taskStatusId = await this.requireStatusId(TASK_STATUS_CODE);

    const now = nowLocal();
    const created = { created_by: actor.username, created_at: now };
    const off = {
      is_active: false,
      updated_by: actor.username,
      updated_at: now,
    };

    const keepUsers = new Set(dto.evaluator_user_ids);
    const removedEvaluatorIds = current.assignment_evaluators
      .filter((e) => !keepUsers.has(e.user_id))
      .map((e) => e.id);
    const existingUsers = new Set(
      current.assignment_evaluators.map((e) => e.user_id),
    );
    const addedUsers = dto.evaluator_user_ids.filter(
      (userId) => !existingUsers.has(userId),
    );

    const keyOf = (type: string, targetId: string | null) =>
      `${type}:${targetId}`;
    const keepTargets = new Set(targets.map((t) => keyOf(t.type, t.id)));
    const currentTargetKeys = current.assignment_targets.map((t) =>
      keyOf(t.target_type, t.student_id ?? t.user_id ?? t.group_id),
    );
    const removedTargetIds = current.assignment_targets
      .filter((_, i) => !keepTargets.has(currentTargetKeys[i]))
      .map((t) => t.id);
    const addedTargets = targets.filter(
      (t) => !currentTargetKeys.includes(keyOf(t.type, t.id)),
    );

    await this.auditLog.track(
      {
        ...AUDIT_EVENT.EVALUATION_ASSIGNMENT_UPDATED,
        entityId: id,
        description: `title=${title}`,
        actor: this.actorOf(actor),
      },
      () =>
        this.prisma.$transaction(async (tx) => {
          await tx.evaluation_assignments.update({
            where: { id },
            data: {
              form_version_id: dto.form_version_id,
              course_id: dto.course_id,
              title,
              description: dto.description?.trim() || null,
              evaluation_type: dto.evaluation_type,
              start_at: startAt,
              due_at: dueAt,
              is_anonymous: dto.is_anonymous ?? false,
              can_resubmit: canResubmit,
              max_attempts: maxAttempts,
              ...series,
              updated_by: actor.username,
              updated_at: now,
            },
            select: { id: true },
          });

          // ปิดคู่ (และงาน) ของผู้ประเมิน / ผู้ถูกประเมินที่ถูกนำออก
          const removedMatch = {
            assignment_id: id,
            is_active: true,
            OR: [
              { assignment_evaluator_id: { in: removedEvaluatorIds } },
              { assignment_target_id: { in: removedTargetIds } },
            ],
          };
          await tx.evaluation_tasks.updateMany({
            where: { is_active: true, assignment_matches: removedMatch },
            data: off,
          });
          await tx.assignment_matches.updateMany({
            where: removedMatch,
            data: off,
          });
          await tx.assignment_evaluators.updateMany({
            where: { id: { in: removedEvaluatorIds } },
            data: off,
          });
          await tx.assignment_targets.updateMany({
            where: { id: { in: removedTargetIds } },
            data: off,
          });

          await tx.assignment_evaluators.createMany({
            data: addedUsers.map((user_id) => ({
              assignment_id: id,
              user_id,
              ...created,
            })),
          });
          await tx.assignment_targets.createMany({
            data: addedTargets.map((target) => ({
              assignment_id: id,
              target_type: target.type,
              student_id: target.type === 'student' ? target.id : null,
              group_id: target.type === 'group' ? target.id : null,
              user_id: target.type === 'user' ? target.id : null,
              ...created,
            })),
          });

          const evaluators = await tx.assignment_evaluators.findMany({
            where: { assignment_id: id, is_active: true },
            select: { id: true, user_id: true },
          });
          const targetRows = await tx.assignment_targets.findMany({
            where: { assignment_id: id, is_active: true },
            select: { id: true },
          });

          // หัวข้อของผู้ประเมินตั้งใหม่ทั้งหมด (ไม่มีความคืบหน้าผูกอยู่)
          await tx.assignment_evaluator_criteria.updateMany({
            where: {
              is_active: true,
              assignment_evaluators: { assignment_id: id },
            },
            data: off,
          });
          await tx.assignment_evaluator_criteria.createMany({
            data: evaluators.flatMap((evaluator) =>
              (criteriaByEvaluator.get(evaluator.user_id) ?? []).map(
                (rubric_criteria_id) => ({
                  assignment_evaluator_id: evaluator.id,
                  rubric_criteria_id,
                  ...created,
                }),
              ),
            ),
          });

          // สร้างคู่ + งานเฉพาะคู่ที่ยังไม่มี
          const existingPairs = new Set(
            (
              await tx.assignment_matches.findMany({
                where: { assignment_id: id, is_active: true },
                select: {
                  assignment_evaluator_id: true,
                  assignment_target_id: true,
                },
              })
            ).map(
              (m) => `${m.assignment_evaluator_id}:${m.assignment_target_id}`,
            ),
          );
          const matches = await tx.assignment_matches.createManyAndReturn({
            data: evaluators.flatMap((evaluator) =>
              targetRows
                .filter(
                  (target) =>
                    !existingPairs.has(`${evaluator.id}:${target.id}`),
                )
                .map((target) => ({
                  assignment_id: id,
                  assignment_evaluator_id: evaluator.id,
                  assignment_target_id: target.id,
                  ...created,
                })),
            ),
            select: { id: true },
          });
          await tx.evaluation_tasks.createMany({
            data: matches.map((match) => ({
              status_id: taskStatusId,
              assignment_match_id: match.id,
              ...created,
            })),
          });

          // ผู้ประเมิน / ผู้ถูกประเมิน / หัวข้อเปลี่ยน -> ผลสรุปเดิมใช้ไม่ได้แล้ว
          await this.scoring.recalculateAssignment(tx, id, {
            username: actor.username,
            now,
          });
        }, RECALCULATE_TRANSACTION_OPTIONS),
    );

    // ผู้ประเมินที่เพิ่มเข้ามาใหม่ได้รับแจ้ง (คนเดิมถูกกันด้วย dedupe)
    await this.notifyAssigned(id);

    return ServiceResponse.ok(
      await this.getModel(id),
      'Evaluation assignment updated successfully',
    );
  }

  /** ลบ (soft delete) การมอบหมาย พร้อมผู้ประเมิน ผู้ถูกประเมิน และงานประเมินทั้งหมด */
  async remove(id: string, actor: AuthUser): Promise<ServiceResponse<null>> {
    await this.auditLog.track(
      {
        ...AUDIT_EVENT.EVALUATION_ASSIGNMENT_DELETED,
        entityId: id,
        actor: this.actorOf(actor),
      },
      async () => {
        const row = await this.prisma.evaluation_assignments.findFirst({
          where: { id, is_active: true },
          select: { id: true },
        });
        if (!row) {
          throw new NotFoundException('Evaluation assignment not found');
        }
        const off = {
          is_active: false,
          updated_at: nowLocal(),
          updated_by: actor.username,
        };
        const active = { assignment_id: id, is_active: true };
        const results = { assignment_id: id, is_active: true };
        return this.prisma.$transaction([
          this.prisma.evaluation_result_details.updateMany({
            where: { is_active: true, evaluation_results: results },
            data: off,
          }),
          this.prisma.evaluation_results.updateMany({
            where: results,
            data: off,
          }),
          this.prisma.evaluation_tasks.updateMany({
            where: { is_active: true, assignment_matches: active },
            data: off,
          }),
          this.prisma.assignment_matches.updateMany({
            where: active,
            data: off,
          }),
          this.prisma.assignment_evaluator_criteria.updateMany({
            where: { is_active: true, assignment_evaluators: active },
            data: off,
          }),
          this.prisma.assignment_evaluators.updateMany({
            where: active,
            data: off,
          }),
          this.prisma.assignment_targets.updateMany({
            where: active,
            data: off,
          }),
          this.prisma.evaluation_assignments.update({
            where: { id },
            data: off,
            select: { id: true },
          }),
        ]);
      },
    );

    return ServiceResponse.empty('Evaluation assignment deleted successfully');
  }

  // ==========================================================================
  // helpers
  // ==========================================================================

  private actorOf(actor: AuthUser) {
    return {
      id: actor.userId,
      name: actor.username,
      type: AUDIT_ACTOR_TYPE.USER,
    };
  }

  private async getModel(id: string): Promise<EvaluatorAssignmentModel> {
    const row = await this.prisma.evaluation_assignments.findFirst({
      where: { id, is_active: true },
      select: evaluatorAssignmentSelect,
    });
    if (!row) {
      throw new NotFoundException('Evaluation assignment not found');
    }
    return toEvaluatorAssignmentModel(row);
  }

  /**
   * กติกาการแก้ไขหลังปล่อยงานแล้ว — กันไม่ให้คำตอบ / คะแนนที่ส่งแล้วผิดความหมาย
   *  - เริ่มแล้ว: เปลี่ยนวันเริ่มไม่ได้
   *  - มีคนส่งแล้ว: เปลี่ยนรายวิชา ประเภท แบบฟอร์ม เกณฑ์ และการแบ่งหัวข้อของผู้ประเมินเดิมไม่ได้
   *    และลดจำนวนครั้งที่ส่งได้ให้น้อยกว่าที่มีคนส่งไปแล้วไม่ได้
   * ผู้ประเมิน / ผู้ถูกประเมิน เพิ่ม-ลดได้ (ผลคะแนนคิดใหม่ให้ใน recalculateAssignment)
   */
  private assertEditable(
    current: {
      start_at: Date;
      course_id: string;
      evaluation_type: string;
      form_version_id: string;
      assignment_evaluators: Array<{
        user_id: string;
        assignment_evaluator_criteria: Array<{
          rubric_criteria_id: string;
          rubric_criteria: { rubric_id: string };
        }>;
      }>;
      assignment_matches: Array<{
        evaluation_tasks: {
          is_active: boolean;
          statuses: { code: string };
          evaluation_responses: Array<{ attempt_no: number }>;
        } | null;
      }>;
    },
    dto: CreateEvaluatorAssignmentDto,
    next: {
      startAt: Date;
      maxAttempts: number;
      criteriaByEvaluator: Map<string, string[]>;
    },
  ): void {
    const locked: string[] = [];
    const started = current.start_at.getTime() <= nowLocal().getTime();
    if (
      started &&
      Math.abs(current.start_at.getTime() - next.startAt.getTime()) >= 60_000
    ) {
      locked.push('start_at');
    }

    const tasks = current.assignment_matches
      .map((m) => m.evaluation_tasks)
      .filter((t): t is NonNullable<typeof t> => Boolean(t?.is_active));
    const submitted = tasks.filter((t) =>
      SUBMITTED_TASK_CODES.includes(t.statuses.code),
    ).length;

    if (submitted > 0) {
      if (dto.course_id !== current.course_id) locked.push('course_id');
      if (dto.evaluation_type !== current.evaluation_type) {
        locked.push('evaluation_type');
      }
      if (dto.form_version_id !== current.form_version_id) {
        locked.push('form_version_id');
      }
      const currentRubric = current.assignment_evaluators
        .flatMap((e) => e.assignment_evaluator_criteria)
        .map((c) => c.rubric_criteria.rubric_id)[0];
      if (currentRubric && dto.rubric_id !== currentRubric) {
        locked.push('rubric_id');
      }
      // ผู้ประเมินที่ยังอยู่ต้องได้หัวข้อชุดเดิม
      const sameTopics = current.assignment_evaluators.every((e) => {
        const wanted = next.criteriaByEvaluator.get(e.user_id);
        if (!wanted) return true; // ถูกนำออก
        const before = new Set(
          e.assignment_evaluator_criteria.map((c) => c.rubric_criteria_id),
        );
        return (
          before.size === wanted.length && wanted.every((id) => before.has(id))
        );
      });
      if (!sameTopics) locked.push('topic_split');

      const usedAttempts = Math.max(
        0,
        ...tasks.flatMap((t) =>
          t.evaluation_responses.map((r) => r.attempt_no),
        ),
      );
      if (next.maxAttempts < usedAttempts) locked.push('max_attempts');
    }

    if (locked.length) {
      throw new BadRequestException(
        `Cannot change ${locked.join(', ')} after the evaluation has started or been submitted`,
      );
    }
  }

  /** ตรวจข้อมูลที่ใช้ร่วมกันของการสร้าง / แก้ไข แล้วคืนค่าที่พร้อมบันทึก */
  private async prepare(dto: CreateEvaluatorAssignmentDto, actor: AuthUser) {
    const title = dto.title.trim();
    if (!title) throw new BadRequestException('title must not be empty');

    const startAt = toLocalTime(new Date(dto.start_at));
    const dueAt = toLocalTime(new Date(dto.due_at));
    if (dueAt.getTime() <= startAt.getTime()) {
      throw new BadRequestException('due_at must be after start_at');
    }

    const canResubmit = dto.can_resubmit ?? false;
    const maxAttempts = canResubmit ? (dto.max_attempts ?? 2) : 1;
    if (canResubmit && maxAttempts < 2) {
      throw new BadRequestException(
        'max_attempts must be at least 2 when can_resubmit is true',
      );
    }

    await this.ensureCourseExists(dto.course_id);
    const criteriaIds = await this.getRubricCriteriaIds(
      dto.rubric_id,
      dto.form_version_id,
    );
    const scope = await this.access.academicScope(actor);
    await this.ensureEvaluatorsExist(dto.evaluator_user_ids, scope);
    const targets = this.uniqueTargets(dto.targets);
    await this.ensureTargetsInCourse(targets, dto.course_id, scope);
    const criteriaByEvaluator = this.resolveCriteriaByEvaluator(
      dto,
      criteriaIds,
    );

    return {
      title,
      startAt,
      dueAt,
      canResubmit,
      maxAttempts,
      targets,
      criteriaByEvaluator,
    };
  }

  /**
   * ตรวจและคืนค่า series_id / round_no / weight ที่จะบันทึก
   * - ไม่ส่งมา = ใช้ค่าเดิม (ตอนแก้ไข) หรือ null (ตอนสร้าง), null = นำออกจากชุด
   * - series_id กับ round_no ต้องมีค่าพร้อมกัน
   * - ชุดต้อง active และเป็นรายวิชาเดียวกับงานประเมิน
   * - round_no ไม่เกิน total_rounds (ถ้ากำหนด) และไม่ซ้ำกับงานอื่นในชุด
   */
  private async resolveSeriesLink(
    dto: CreateEvaluatorAssignmentDto,
    assignmentId?: string,
    current?: {
      series_id: string | null;
      round_no: number | null;
      weight: Prisma.Decimal | null;
    },
  ): Promise<{
    series_id: string | null;
    round_no: number | null;
    weight: number | null;
  }> {
    const seriesId =
      dto.series_id !== undefined
        ? dto.series_id
        : (current?.series_id ?? null);
    const roundNo =
      dto.round_no !== undefined ? dto.round_no : (current?.round_no ?? null);
    const weight =
      dto.weight !== undefined
        ? dto.weight
        : current?.weight != null
          ? Number(current.weight)
          : null;

    if (!seriesId) {
      if (dto.round_no != null) {
        throw new BadRequestException('round_no requires series_id');
      }
      return { series_id: null, round_no: null, weight: null };
    }
    if (roundNo == null) {
      throw new BadRequestException('round_no is required with series_id');
    }

    const series = await this.prisma.evaluation_series.findFirst({
      where: { id: seriesId, is_active: true },
      select: { course_id: true, total_rounds: true },
    });
    if (!series) throw new NotFoundException('Evaluation series not found');
    if (series.course_id !== dto.course_id) {
      throw new BadRequestException(
        'Evaluation series belongs to a different course',
      );
    }
    if (series.total_rounds !== null && roundNo > series.total_rounds) {
      throw new BadRequestException(
        `round_no must not exceed total_rounds (${series.total_rounds})`,
      );
    }
    const taken = await this.prisma.evaluation_assignments.findFirst({
      where: {
        series_id: seriesId,
        round_no: roundNo,
        is_active: true,
        ...(assignmentId ? { id: { not: assignmentId } } : {}),
      },
      select: { id: true },
    });
    if (taken) {
      throw new ConflictException(
        `Round ${roundNo} already exists in this evaluation series`,
      );
    }
    return { series_id: seriesId, round_no: roundNo, weight };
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

  private async ensureCourseExists(courseId: string): Promise<string> {
    const row = await this.prisma.courses.findFirst({
      where: { id: courseId, is_active: true },
      select: { id: true, department_id: true },
    });
    if (!row) throw new NotFoundException('Course not found');
    return row.department_id;
  }

  /** นิสิตของรายวิชา: อยู่ในกลุ่มของรายวิชา หรืออยู่สาขาเดียวกับรายวิชาแม้ยังไม่มีกลุ่ม */
  /** นิสิตที่เปิดใช้งาน ในภาควิชาตามขอบเขตกลุ่มสิทธิ์ (null = ทุกภาควิชา) */
  private studentInScope(scope: DepartmentScope): Prisma.studentsWhereInput {
    return { is_active: true, ...departmentWhere(scope) };
  }

  /**
   * ผู้ใช้ที่เลือกเป็นผู้ประเมิน/ผู้ถูกประเมินได้: นิสิตตามภาควิชาในขอบเขต
   * ผู้ใช้อื่น (อาจารย์ พี่เลี้ยง ฯลฯ) ไม่มีภาควิชา จึงเลือกได้ทุกคน
   */
  private personInScope(scope: DepartmentScope): Prisma.UserWhereInput {
    return {
      is_active: true,
      OR: [
        { students: { is: this.studentInScope(scope) } },
        { NOT: { students: { is: { is_active: true } } } },
      ],
    };
  }

  /** เกณฑ์ต้องใช้งานได้ และอยู่บน form version ที่เผยแพร่แล้วเดียวกับที่ส่งมา */
  private async getRubricCriteriaIds(
    rubricId: string,
    formVersionId: string,
  ): Promise<string[]> {
    const rubric = await this.prisma.rubrics.findFirst({
      where: {
        id: rubricId,
        form_version_id: formVersionId,
        ...usableRubricWhere,
        form_versions: {
          ...publishedVersionWhere,
          forms: { is_active: true },
        },
      },
      select: {
        rubric_criteria: { where: { is_active: true }, select: { id: true } },
      },
    });
    if (!rubric) {
      throw new BadRequestException(
        'Rubric is not usable with the selected published form version',
      );
    }
    if (rubric.rubric_criteria.length === 0) {
      throw new BadRequestException('Rubric has no criteria');
    }
    return rubric.rubric_criteria.map((c) => c.id);
  }

  private async ensureEvaluatorsExist(
    userIds: string[],
    scope: DepartmentScope,
  ): Promise<void> {
    const count = await this.prisma.user.count({
      where: { id: { in: userIds }, ...this.personInScope(scope) },
    });
    if (count !== userIds.length) {
      throw new BadRequestException('Some evaluators were not found');
    }
  }

  private uniqueTargets(
    targets: AssignmentTargetInputDto[],
  ): AssignmentTargetInputDto[] {
    const seen = new Map<string, AssignmentTargetInputDto>();
    for (const target of targets) {
      seen.set(`${target.type}:${target.id}`, target);
    }
    return [...seen.values()];
  }

  /** กลุ่มต้องอยู่ในรายวิชานี้ นิสิต/ผู้ใช้ต้องอยู่ในขอบเขตกลุ่มสิทธิ์ (กติกาเดียวกับรายชื่อที่เลือกได้) */
  private async ensureTargetsInCourse(
    targets: AssignmentTargetInputDto[],
    courseId: string,
    scope: DepartmentScope,
  ): Promise<void> {
    await this.ensureCourseExists(courseId);
    const inCourse = {
      group_members: { some: { course_id: courseId, is_active: true } },
    };
    const studentIds = targets
      .filter((t) => t.type === 'student')
      .map((t) => t.id);
    const groupIds = targets.filter((t) => t.type === 'group').map((t) => t.id);
    const userIds = targets.filter((t) => t.type === 'user').map((t) => t.id);

    const [students, groups, users] = await Promise.all([
      studentIds.length
        ? this.prisma.students.count({
            where: {
              id: { in: studentIds },
              ...this.studentInScope(scope),
            },
          })
        : 0,
      groupIds.length
        ? this.prisma.groups.count({
            where: { id: { in: groupIds }, is_active: true, ...inCourse },
          })
        : 0,
      userIds.length
        ? this.prisma.user.count({
            where: { id: { in: userIds }, ...this.personInScope(scope) },
          })
        : 0,
    ]);
    if (
      students !== studentIds.length ||
      groups !== groupIds.length ||
      users !== userIds.length
    ) {
      throw new BadRequestException(
        'Some targets were not found in the selected course',
      );
    }
  }

  /**
   * user_id → rubric_criteria_id[] ที่ผู้ประเมินคนนั้นให้คะแนน
   * แบ่งหัวข้อ: ทุกหัวข้อต้องมีเจ้าของคนเดียว และเจ้าของต้องอยู่ในรายชื่อผู้ประเมิน
   * ผู้ประเมินที่ไม่อยู่ใน topic_split (ไม่ได้รับหัวข้อ) จะให้คะแนนได้ทุกหัวข้อ
   */
  private resolveCriteriaByEvaluator(
    dto: CreateEvaluatorAssignmentDto,
    criteriaIds: string[],
  ): Map<string, string[]> {
    if (!dto.topic_split?.length) {
      return new Map(dto.evaluator_user_ids.map((id) => [id, criteriaIds]));
    }

    const evaluatorIds = new Set(dto.evaluator_user_ids);
    const rubricCriteria = new Set(criteriaIds);
    const owned = new Set<string>();
    const result = new Map<string, string[]>();

    for (const split of dto.topic_split) {
      if (!evaluatorIds.has(split.evaluator_user_id)) {
        throw new BadRequestException(
          'topic_split contains an evaluator that is not in evaluator_user_ids',
        );
      }
      if (result.has(split.evaluator_user_id)) {
        throw new BadRequestException('topic_split lists an evaluator twice');
      }
      for (const criterionId of split.rubric_criteria_ids) {
        if (!rubricCriteria.has(criterionId)) {
          throw new BadRequestException(
            'topic_split contains a criterion outside the selected rubric',
          );
        }
        if (owned.has(criterionId)) {
          throw new BadRequestException(
            'Each criterion can be owned by only one evaluator',
          );
        }
        owned.add(criterionId);
      }
      result.set(split.evaluator_user_id, split.rubric_criteria_ids);
    }

    if (owned.size !== rubricCriteria.size) {
      throw new BadRequestException(
        'Every criterion must be assigned to an evaluator',
      );
    }
    for (const evaluatorId of dto.evaluator_user_ids) {
      if (!result.has(evaluatorId)) result.set(evaluatorId, criteriaIds);
    }
    return result;
  }
}

/** สถานะคำนวณจากช่วงเวลา (ตรงกับ assignmentStateOf) */
function statusWhere(
  status: 'scheduled' | 'active' | 'closed',
  now: Date,
): Prisma.evaluation_assignmentsWhereInput {
  if (status === 'scheduled') return { start_at: { gt: now } };
  if (status === 'closed') return { due_at: { lt: now } };
  return { start_at: { lte: now }, due_at: { gte: now } };
}

/** ลำดับตามหัวคอลัมน์/ตัวเลือก "เรียงตาม" — ไม่ระบุ = ใกล้ครบกำหนดก่อน */
function assignmentOrderBy(
  query: ListEvaluatorAssignmentsDto,
): Prisma.evaluation_assignmentsOrderByWithRelationInput[] {
  const dir = query.sort_dir;
  switch (query.sort_field) {
    case 'title':
      return [{ title: dir }];
    case 'created_at':
      return [{ created_at: dir }];
    case 'start_at':
      return [{ start_at: dir }];
    case 'status':
      return [{ start_at: dir }, { due_at: dir }];
    case 'type':
      return [{ evaluation_type: dir }, { due_at: 'asc' }];
    case 'form':
      return [{ form_versions: { forms: { name: dir } } }, { due_at: 'asc' }];
    case 'people':
      return [{ assignment_evaluators: { _count: dir } }, { due_at: 'asc' }];
    case 'due':
      return [{ due_at: dir }];
    default:
      return [{ due_at: 'asc' }];
  }
}
