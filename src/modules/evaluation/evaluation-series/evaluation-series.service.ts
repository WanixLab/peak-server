import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { nowLocal } from '../../../common/time.util';
import { AUDIT_ACTOR_TYPE, AUDIT_EVENT } from '../../../constants';
import { PrismaService } from '../../../database/prisma.service';
import { ServiceResponse } from '../../../response';
import { AuditLogService } from '../../activity-logs/audit-log/audit-log.service';
import { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import {
  EVALUATION_TYPES,
  EvaluationType,
  TargetType,
} from '../evaluator-assignment/dto/create-evaluator-assignment.dto';
import { CreatedEvaluatorAssignmentModel } from '../evaluator-assignment/entity/evaluator-assignment.model';
import { EvaluatorAssignmentService } from '../evaluator-assignment/evaluator-assignment.service';
import { assignmentStateOf } from '../evaluator-assignment/mapper/evaluator-assignment.mapper';
import { SUBMITTED_TASK_CODES } from '../evaluator-assignment/select/evaluator-assignment.select';
import { CreateEvaluationSeriesDto } from './dto/create-evaluation-series.dto';
import { CreateNextRoundDto } from './dto/create-next-round.dto';
import { ListEvaluationSeriesDto } from './dto/list-evaluation-series.dto';
import { UpdateEvaluationSeriesDto } from './dto/update-evaluation-series.dto';
import {
  EvaluationSeriesDetailModel,
  EvaluationSeriesSummaryModel,
  PagedEvaluationSeriesModel,
  SeriesTargetScoreModel,
} from './entity/evaluation-series.model';
import { auditChanges } from '../../activity-logs/audit-log/utils/audit-diff.util';

const DEFAULT_STATUS_CODE = 'ACTIVE';

/** ชุดพร้อมงานแต่ละครั้งที่ active — ใช้ทั้งรายการและรายละเอียด */
const seriesSelect = {
  id: true,
  code: true,
  name: true,
  description: true,
  total_rounds: true,
  score_method: true,
  created_by: true,
  created_at: true,
  updated_by: true,
  updated_at: true,
  courses: { select: { id: true, course_code: true, name: true } },
  semesters: { select: { id: true, name: true } },
  statuses: { select: { id: true, code: true, name: true } },
  evaluation_assignments: {
    where: { is_active: true },
    orderBy: { round_no: 'asc' },
    select: {
      id: true,
      round_no: true,
      title: true,
      weight: true,
      evaluation_type: true,
      start_at: true,
      due_at: true,
      closed_at: true,
      results_released_at: true,
      form_versions: {
        select: {
          version_no: true,
          forms: { select: { id: true, code: true, name: true } },
        },
      },
    },
  },
} satisfies Prisma.evaluation_seriesSelect;

type SeriesRow = Prisma.evaluation_seriesGetPayload<{
  select: typeof seriesSelect;
}>;

/** จำนวนงานประเมินของแต่ละครั้ง */
interface RoundTaskCount {
  assignment_id: string;
  task_count: bigint;
  submitted_count: bigint;
}

/** แถวจาก get_evaluation_series_scores() — 1 แถว = ผู้ถูกประเมิน x ครั้ง */
interface SeriesScoreRow {
  target_type: string;
  target_id: string;
  target_code: string | null;
  target_name: string | null;
  round_no: number;
  assignment_id: string;
  assignment_title: string;
  weight: Prisma.Decimal | null;
  score: Prisma.Decimal | null;
  max_score: Prisma.Decimal | null;
  score_percent: Prisma.Decimal | null;
  is_passed: boolean | null;
  score_method: string;
  total_rounds: number;
  graded_rounds: bigint;
  total_score: Prisma.Decimal | null;
  total_max_score: Prisma.Decimal | null;
  total_percent: Prisma.Decimal | null;
}

const num = (value: Prisma.Decimal | null): number | null =>
  value == null ? null : Number(value);

@Injectable()
export class EvaluationSeriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
    private readonly assignments: EvaluatorAssignmentService,
  ) {}

  /** ชุดที่ active พร้อมงานแต่ละครั้ง เรียงล่าสุดขึ้นก่อน — `scopeWhere` = ขอบเขตของผู้เรียก */
  async findAll(
    query: ListEvaluationSeriesDto,
    scopeWhere: Prisma.evaluation_seriesWhereInput,
  ): Promise<ServiceResponse<PagedEvaluationSeriesModel>> {
    const and: Prisma.evaluation_seriesWhereInput[] = [
      { is_active: true },
      scopeWhere,
    ];
    if (query.series_id) and.push({ id: query.series_id });
    if (query.course_id) and.push({ course_id: query.course_id });
    if (query.semester_id) and.push({ semester_id: query.semester_id });
    const keyword = query.keyword?.trim();
    if (keyword) {
      const contains = { contains: keyword, mode: 'insensitive' as const };
      and.push({
        OR: [
          { code: contains },
          { name: contains },
          { courses: { OR: [{ course_code: contains }, { name: contains }] } },
        ],
      });
    }
    const where: Prisma.evaluation_seriesWhereInput = { AND: and };
    const [rows, total_count, summary] = await Promise.all([
      this.prisma.evaluation_series.findMany({
        where,
        select: seriesSelect,
        orderBy: [{ created_at: 'desc' }, { id: 'asc' }],
        skip: query.page * query.page_size,
        take: query.page_size,
      }),
      this.prisma.evaluation_series.count({ where }),
      this.summarize(scopeWhere),
    ]);
    return ServiceResponse.ok(
      { items: await this.toModels(rows), total_count, summary },
      'Evaluation series retrieved successfully',
    );
  }

  async findOne(
    id: string,
  ): Promise<ServiceResponse<EvaluationSeriesDetailModel>> {
    return ServiceResponse.ok(
      await this.getDetail(id),
      'Evaluation series retrieved successfully',
    );
  }

  async create(
    dto: CreateEvaluationSeriesDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<EvaluationSeriesDetailModel>> {
    const code = dto.code.trim().toUpperCase();
    const name = dto.name.trim();
    const statusId = await this.requireStatusId(
      dto.status_code ?? DEFAULT_STATUS_CODE,
    );
    await this.ensureCourseExists(dto.course_id);
    if (dto.semester_id) await this.ensureSemesterExists(dto.semester_id);
    await this.ensureCodeUnique(dto.course_id, code);

    const created = await this.auditLog.track(
      {
        ...AUDIT_EVENT.EVALUATION_SERIES_CREATED,
        description: `code=${code} name=${name}`,
        actor: this.actorOf(actor),
      },
      () =>
        this.prisma.evaluation_series.create({
          data: {
            status_id: statusId,
            course_id: dto.course_id,
            semester_id: dto.semester_id ?? null,
            code,
            name,
            description: dto.description?.trim() || null,
            total_rounds: dto.total_rounds ?? null,
            score_method: dto.score_method ?? 'WEIGHTED',
            created_by: actor.username,
            created_at: nowLocal(),
          },
          select: { id: true },
        }),
      (result) => result.id,
    );

    return ServiceResponse.created(
      await this.getDetail(created.id),
      'Evaluation series created successfully',
    );
  }

  async update(
    id: string,
    dto: UpdateEvaluationSeriesDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<EvaluationSeriesDetailModel>> {
    const current = await this.requireSeries(id);
    const code = dto.code?.trim().toUpperCase();
    if (code && code !== current.code) {
      await this.ensureCodeUnique(current.course_id, code, id);
    }
    if (dto.semester_id) await this.ensureSemesterExists(dto.semester_id);
    // null = ไม่จำกัดจำนวนครั้ง
    if (dto.total_rounds != null) {
      const latest = await this.latestRoundNo(id);
      if (latest !== null && dto.total_rounds < latest) {
        throw new BadRequestException(
          `total_rounds cannot be less than the latest round (${latest})`,
        );
      }
    }
    const statusId = dto.status_code
      ? await this.requireStatusId(dto.status_code)
      : undefined;

    const before = await this.prisma.evaluation_series.findUnique({
      where: { id },
    });
    await this.auditLog.track(
      {
        ...AUDIT_EVENT.EVALUATION_SERIES_UPDATED,
        entityId: id,
        actor: this.actorOf(actor),
        changes: auditChanges(before, {
          status_id: statusId,
          semester_id: dto.semester_id,
          code,
          name: dto.name?.trim(),
          description:
            dto.description === undefined
              ? undefined
              : dto.description.trim() || null,
          total_rounds: dto.total_rounds,
          score_method: dto.score_method,
        }),
      },
      () =>
        this.prisma.evaluation_series.update({
          where: { id },
          data: {
            status_id: statusId,
            semester_id: dto.semester_id,
            code,
            name: dto.name?.trim(),
            description:
              dto.description === undefined
                ? undefined
                : dto.description.trim() || null,
            total_rounds: dto.total_rounds,
            score_method: dto.score_method,
            updated_by: actor.username,
            updated_at: nowLocal(),
          },
          select: { id: true },
        }),
    );

    return ServiceResponse.ok(
      await this.getDetail(id),
      'Evaluation series updated successfully',
    );
  }

  /** ลบ (soft delete) ได้เมื่อไม่มีงานประเมินที่ active ผูกอยู่ — ให้ลบหรือย้ายงานออกก่อน */
  async remove(id: string, actor: AuthUser): Promise<ServiceResponse<null>> {
    await this.requireSeries(id);
    const linked = await this.prisma.evaluation_assignments.count({
      where: { series_id: id, is_active: true },
    });
    if (linked > 0) {
      throw new ConflictException(
        `Evaluation series still has ${linked} active evaluation assignment(s)`,
      );
    }

    await this.auditLog.track(
      {
        ...AUDIT_EVENT.EVALUATION_SERIES_DELETED,
        entityId: id,
        actor: this.actorOf(actor),
      },
      () =>
        this.prisma.evaluation_series.update({
          where: { id },
          data: {
            is_active: false,
            updated_by: actor.username,
            updated_at: nowLocal(),
          },
          select: { id: true },
        }),
    );
    return ServiceResponse.empty('Evaluation series deleted successfully');
  }

  /**
   * สร้างงานประเมินครั้งถัดไป (round_no = ครั้งล่าสุด + 1) โดยคัดลอกผู้ประเมิน
   * ผู้ถูกประเมิน และการตั้งค่าจากครั้งล่าสุด ส่วนแบบฟอร์ม/เกณฑ์/ช่วงเวลารับจาก request
   *
   * การแบ่งหัวข้อ (topic split) ไม่ถูกคัดลอก เพราะเกณฑ์ของครั้งใหม่เป็นคนละชุด
   * — ผู้ประเมินทุกคนได้ครบทุกหัวข้อ แก้ภายหลังได้ที่ PUT /evaluator-assignment/:id
   */
  async createNextRound(
    id: string,
    dto: CreateNextRoundDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<CreatedEvaluatorAssignmentModel>> {
    const series = await this.requireSeries(id);
    const previous = await this.prisma.evaluation_assignments.findFirst({
      where: { series_id: id, is_active: true },
      orderBy: { round_no: 'desc' },
      select: {
        round_no: true,
        weight: true,
        evaluation_type: true,
        is_anonymous: true,
        can_resubmit: true,
        max_attempts: true,
        assignment_evaluators: {
          where: { is_active: true },
          select: { user_id: true },
        },
        assignment_targets: {
          where: { is_active: true },
          select: {
            target_type: true,
            student_id: true,
            group_id: true,
            user_id: true,
          },
        },
      },
    });
    if (!previous) {
      throw new BadRequestException(
        'Evaluation series has no rounds yet — create round 1 with POST /evaluator-assignment',
      );
    }

    const evaluationType = previous.evaluation_type as EvaluationType;
    if (!EVALUATION_TYPES.includes(evaluationType)) {
      throw new BadRequestException(
        `Previous round has an unknown evaluation_type: ${previous.evaluation_type}`,
      );
    }

    return this.assignments.create(
      {
        title: dto.title,
        description: dto.description,
        evaluation_type: evaluationType,
        course_id: series.course_id,
        form_version_id: dto.form_version_id,
        rubric_id: dto.rubric_id,
        evaluator_user_ids: previous.assignment_evaluators.map(
          (e) => e.user_id,
        ),
        targets: previous.assignment_targets.map((t) => ({
          type: t.target_type as TargetType,
          id: (t.student_id ?? t.user_id ?? t.group_id)!,
        })),
        start_at: dto.start_at,
        due_at: dto.due_at,
        is_anonymous: previous.is_anonymous,
        can_resubmit: previous.can_resubmit,
        max_attempts: previous.max_attempts,
        series_id: id,
        round_no: (previous.round_no ?? 0) + 1,
        weight: dto.weight ?? num(previous.weight),
      },
      actor,
    );
  }

  /** คะแนนรายครั้ง + คะแนนรวมของผู้ถูกประเมินทุกคนในชุด (หรือคนเดียวเมื่อระบุ targetId) */
  async findScores(
    id: string,
    targetId?: string,
  ): Promise<ServiceResponse<SeriesTargetScoreModel[]>> {
    await this.requireSeries(id);
    const rows = await this.prisma.$queryRaw<SeriesScoreRow[]>`
      SELECT * FROM get_evaluation_series_scores(
        p_series_id      => ${id}::uuid,
        filter_target_id => ${targetId ?? null}::uuid
      )`;
    if (targetId && rows.length === 0) {
      throw new NotFoundException('Target not found in this evaluation series');
    }

    const byTarget = new Map<string, SeriesTargetScoreModel>();
    for (const row of rows) {
      const key = `${row.target_type}:${row.target_id}`;
      let target = byTarget.get(key);
      if (!target) {
        target = {
          target_type: row.target_type,
          target_id: row.target_id,
          target_code: row.target_code,
          target_name: row.target_name,
          score_method: row.score_method,
          total_rounds: row.total_rounds,
          graded_rounds: Number(row.graded_rounds),
          total_score: num(row.total_score),
          total_max_score: num(row.total_max_score),
          total_percent: num(row.total_percent),
          rounds: [],
        };
        byTarget.set(key, target);
      }
      target.rounds.push({
        round_no: row.round_no,
        assignment_id: row.assignment_id,
        assignment_title: row.assignment_title,
        weight: num(row.weight),
        score: num(row.score),
        max_score: num(row.max_score),
        score_percent: num(row.score_percent),
        is_passed: row.is_passed,
      });
    }

    return ServiceResponse.ok(
      [...byTarget.values()],
      'Evaluation series scores retrieved successfully',
    );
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

  private async getDetail(id: string): Promise<EvaluationSeriesDetailModel> {
    const row = await this.prisma.evaluation_series.findFirst({
      where: { id, is_active: true },
      select: seriesSelect,
    });
    if (!row) throw new NotFoundException('Evaluation series not found');
    return (await this.toModels([row]))[0];
  }

  private async toModels(
    rows: SeriesRow[],
  ): Promise<EvaluationSeriesDetailModel[]> {
    const counts = await this.countTasks(
      rows.flatMap((row) => row.evaluation_assignments.map((a) => a.id)),
    );
    return rows.map((row) => {
      const rounds = row.evaluation_assignments.map((a) => ({
        round_no: a.round_no!,
        assignment_id: a.id,
        title: a.title,
        weight: num(a.weight),
        evaluation_type: a.evaluation_type,
        start_at: a.start_at,
        due_at: a.due_at,
        form: {
          ...a.form_versions.forms,
          version_no: a.form_versions.version_no,
        },
        status: assignmentStateOf(a.start_at, a.due_at),
        closed_at: a.closed_at,
        results_released_at: a.results_released_at,
        task_count: Number(counts.get(a.id)?.task_count ?? 0),
        submitted_count: Number(counts.get(a.id)?.submitted_count ?? 0),
      }));
      return {
        id: row.id,
        code: row.code,
        name: row.name,
        description: row.description,
        total_rounds: row.total_rounds,
        score_method: row.score_method,
        course: {
          id: row.courses.id,
          code: row.courses.course_code,
          name: row.courses.name,
        },
        semester: row.semesters
          ? { id: row.semesters.id, code: null, name: row.semesters.name }
          : null,
        status: row.statuses,
        round_count: rounds.length,
        latest_round_no: rounds.at(-1)?.round_no ?? null,
        created_by: row.created_by,
        created_at: row.created_at,
        updated_by: row.updated_by,
        updated_at: row.updated_at,
        rounds,
      };
    });
  }

  /** ตัวเลขสรุป — นับทุกชุดในขอบเขต ไม่ขึ้นกับตัวกรอง */
  private async summarize(
    scopeWhere: Prisma.evaluation_seriesWhereInput,
  ): Promise<EvaluationSeriesSummaryModel> {
    const series = await this.prisma.evaluation_series.findMany({
      where: { AND: [{ is_active: true }, scopeWhere] },
      select: {
        total_rounds: true,
        evaluation_assignments: {
          where: { is_active: true },
          select: { id: true, start_at: true, due_at: true, closed_at: true },
        },
      },
    });
    const rounds = series.flatMap((s) => s.evaluation_assignments);
    const counts = [
      ...(await this.countTasks(rounds.map((r) => r.id))).values(),
    ];
    return {
      total: series.length,
      incomplete: series.filter(
        (s) => s.evaluation_assignments.length < (s.total_rounds ?? 1),
      ).length,
      empty: series.filter((s) => !s.evaluation_assignments.length).length,
      rounds: rounds.length,
      active_rounds: rounds.filter(
        (r) =>
          !r.closed_at && assignmentStateOf(r.start_at, r.due_at) === 'active',
      ).length,
      total_tasks: counts.reduce((sum, c) => sum + Number(c.task_count), 0),
      submitted: counts.reduce((sum, c) => sum + Number(c.submitted_count), 0),
    };
  }

  /** นับงานทั้งหมด/ที่ส่งแล้วของแต่ละครั้งด้วย query เดียว */
  private async countTasks(
    assignmentIds: string[],
  ): Promise<Map<string, RoundTaskCount>> {
    if (!assignmentIds.length) return new Map();
    const rows = await this.prisma.$queryRaw<RoundTaskCount[]>`
      SELECT m.assignment_id,
             count(*) AS task_count,
             count(*) FILTER (WHERE s.code = ANY(${SUBMITTED_TASK_CODES}::text[])) AS submitted_count
      FROM assignment_matches m
      JOIN evaluation_tasks t ON t.assignment_match_id = m.id AND t.is_active
      JOIN statuses s ON s.id = t.status_id
      WHERE m.is_active AND m.assignment_id = ANY(${assignmentIds}::uuid[])
      GROUP BY m.assignment_id`;
    return new Map(rows.map((row) => [row.assignment_id, row]));
  }

  private async requireSeries(id: string) {
    const row = await this.prisma.evaluation_series.findFirst({
      where: { id, is_active: true },
      select: { id: true, code: true, course_id: true, total_rounds: true },
    });
    if (!row) throw new NotFoundException('Evaluation series not found');
    return row;
  }

  private async latestRoundNo(seriesId: string): Promise<number | null> {
    const { _max } = await this.prisma.evaluation_assignments.aggregate({
      where: { series_id: seriesId, is_active: true },
      _max: { round_no: true },
    });
    return _max.round_no;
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

  private async ensureSemesterExists(semesterId: string): Promise<void> {
    const row = await this.prisma.semesters.findFirst({
      where: { id: semesterId, is_active: true },
      select: { id: true },
    });
    if (!row) throw new NotFoundException('Semester not found');
  }

  private async ensureCodeUnique(
    courseId: string,
    code: string,
    excludeId?: string,
  ): Promise<void> {
    const row = await this.prisma.evaluation_series.findFirst({
      where: {
        course_id: courseId,
        code,
        is_active: true,
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      select: { id: true },
    });
    if (row) {
      throw new ConflictException(
        `Evaluation series code ${code} already exists in this course`,
      );
    }
  }
}
