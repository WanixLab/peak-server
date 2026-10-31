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
import { ServiceResponse } from '../../../response';
import { AuditLogService } from '../../activity-logs/audit-log/audit-log.service';
import { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import {
  AssignmentTargetInputDto,
  CreateEvaluatorAssignmentDto,
} from './dto/create-evaluator-assignment.dto';
import { ListAssignmentCandidatesDto } from './dto/list-assignment-candidates.dto';
import { ListEvaluatorAssignmentsDto } from './dto/list-evaluator-assignments.dto';
import { UpdateEvaluatorAssignmentDto } from './dto/update-evaluator-assignment.dto';
import {
  AssignmentCandidatesModel,
  AssignmentFormOptionModel,
  CreatedEvaluatorAssignmentModel,
  EvaluatorAssignmentModel,
  PagedEvaluatorAssignmentModel,
} from './entity/evaluator-assignment.model';
import {
  assignmentStateOf,
  toAssignmentFormOption,
  toEvaluatorAssignmentModel,
} from './mapper/evaluator-assignment.mapper';
import {
  assignmentFormOptionSelect,
  evaluatorAssignmentSelect,
  publishedVersionWhere,
  usableRubricWhere,
} from './select/evaluator-assignment.select';

/** สถานะที่บันทึกลง DB — ช่วงเวลา (scheduled/active/closed) คำนวณจาก start_at/due_at */
const ASSIGNMENT_STATUS_CODE = 'ACTIVE';
const TASK_STATUS_CODE = 'PENDING';

@Injectable()
export class EvaluatorAssignmentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  /** รายการการมอบหมายที่ active เท่านั้น เรียงล่าสุดขึ้นก่อน + แบ่งหน้า/ค้นหา/กรองตามรายวิชา */
  async findAll(
    query: ListEvaluatorAssignmentsDto,
  ): Promise<ServiceResponse<PagedEvaluatorAssignmentModel>> {
    const where: Prisma.evaluation_assignmentsWhereInput = { is_active: true };
    if (query.course_id) {
      where.course_id = query.course_id;
    }
    if (query.keyword) {
      where.OR = [
        { title: { contains: query.keyword, mode: 'insensitive' } },
        {
          courses: {
            OR: [
              { course_code: { contains: query.keyword, mode: 'insensitive' } },
              { name: { contains: query.keyword, mode: 'insensitive' } },
            ],
          },
        },
      ];
    }

    const [rows, total_count] = await Promise.all([
      this.prisma.evaluation_assignments.findMany({
        where,
        select: evaluatorAssignmentSelect,
        orderBy: { created_at: 'desc' },
        skip: query.page * query.page_size,
        take: query.page_size,
      }),
      this.prisma.evaluation_assignments.count({ where }),
    ]);

    return ServiceResponse.ok(
      { items: rows.map(toEvaluatorAssignmentModel), total_count },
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
  async findCandidates(
    query: ListAssignmentCandidatesDto,
  ): Promise<ServiceResponse<AssignmentCandidatesModel>> {
    await this.ensureCourseExists(query.course_id);
    const inCourse = {
      group_members: {
        some: { course_id: query.course_id, is_active: true },
      },
    };

    const [users, students, groups] = await Promise.all([
      this.prisma.user.findMany({
        where: { is_active: true },
        orderBy: { name: 'asc' },
        select: { id: true, name: true },
      }),
      this.prisma.students.findMany({
        where: { is_active: true, users: inCourse },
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
    } = await this.prepare(dto);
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

  async findOne(
    id: string,
  ): Promise<ServiceResponse<EvaluatorAssignmentModel>> {
    return ServiceResponse.ok(
      await this.getModel(id),
      'Evaluation assignment retrieved successfully',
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
        series_id: true,
        round_no: true,
        weight: true,
        assignment_evaluators: {
          where: { is_active: true },
          select: { id: true, user_id: true },
        },
        assignment_targets: {
          where: { is_active: true },
          select: {
            id: true,
            target_type: true,
            student_id: true,
            group_id: true,
          },
        },
      },
    });
    if (!current) {
      throw new NotFoundException('Evaluation assignment not found');
    }

    const {
      title,
      startAt,
      dueAt,
      canResubmit,
      maxAttempts,
      targets,
      criteriaByEvaluator,
    } = await this.prepare(dto);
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
      keyOf(t.target_type, t.student_id ?? t.group_id),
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
        }),
    );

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
        return this.prisma.$transaction([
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

  /** ตรวจข้อมูลที่ใช้ร่วมกันของการสร้าง / แก้ไข แล้วคืนค่าที่พร้อมบันทึก */
  private async prepare(dto: CreateEvaluatorAssignmentDto) {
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
    await this.ensureEvaluatorsExist(dto.evaluator_user_ids);
    const targets = this.uniqueTargets(dto.targets);
    await this.ensureTargetsInCourse(targets, dto.course_id);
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

  private async ensureCourseExists(courseId: string): Promise<void> {
    const row = await this.prisma.courses.findFirst({
      where: { id: courseId, is_active: true },
      select: { id: true },
    });
    if (!row) throw new NotFoundException('Course not found');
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

  private async ensureEvaluatorsExist(userIds: string[]): Promise<void> {
    const count = await this.prisma.user.count({
      where: { id: { in: userIds }, is_active: true },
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

  /** นิสิต/กลุ่มต้อง active และเป็นสมาชิกของรายวิชานี้ */
  private async ensureTargetsInCourse(
    targets: AssignmentTargetInputDto[],
    courseId: string,
  ): Promise<void> {
    const inCourse = {
      group_members: { some: { course_id: courseId, is_active: true } },
    };
    const studentIds = targets
      .filter((t) => t.type === 'student')
      .map((t) => t.id);
    const groupIds = targets.filter((t) => t.type === 'group').map((t) => t.id);

    const [students, groups] = await Promise.all([
      studentIds.length
        ? this.prisma.students.count({
            where: { id: { in: studentIds }, is_active: true, users: inCourse },
          })
        : 0,
      groupIds.length
        ? this.prisma.groups.count({
            where: { id: { in: groupIds }, is_active: true, ...inCourse },
          })
        : 0,
    ]);
    if (students !== studentIds.length || groups !== groupIds.length) {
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
