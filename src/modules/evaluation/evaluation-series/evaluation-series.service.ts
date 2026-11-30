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
import { CreateEvaluationSeriesDto } from './dto/create-evaluation-series.dto';
import { CreateNextRoundDto } from './dto/create-next-round.dto';
import { ListEvaluationSeriesDto } from './dto/list-evaluation-series.dto';
import { UpdateEvaluationSeriesDto } from './dto/update-evaluation-series.dto';
import {
  EvaluationSeriesDetailModel,
  EvaluationSeriesModel,
  PagedEvaluationSeriesModel,
  SeriesTargetScoreModel,
} from './entity/evaluation-series.model';
import { auditChanges } from '../../activity-logs/audit-log/utils/audit-diff.util';

const DEFAULT_STATUS_CODE = 'ACTIVE';

/** แถวจาก get_evaluation_series_list() */
interface SeriesListRow {
  id: string;
  code: string;
  name: string;
  description: string | null;
  total_rounds: number | null;
  score_method: string;
  course_id: string;
  course_code: string;
  course_name: string;
  semester_id: string | null;
  semester_name: string | null;
  status_id: string;
  status_code: string;
  status_name: string;
  round_count: bigint;
  latest_round_no: number | null;
  created_by: string;
  created_at: Date;
  updated_by: string | null;
  updated_at: Date | null;
  total_count: bigint;
}

/** แถวจาก get_evaluation_series_scores() — 1 แถว = ผู้ถูกประเมิน x วงรอบ */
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

  async findAll(
    query: ListEvaluationSeriesDto,
  ): Promise<ServiceResponse<PagedEvaluationSeriesModel>> {
    const filters = Prisma.sql`
        filter_course_id   => ${query.course_id ?? null}::uuid,
        filter_semester_id => ${query.semester_id ?? null}::uuid,
        search_keyword     => ${query.keyword ?? null}::text`;
    const rows = await this.prisma.$queryRaw<SeriesListRow[]>`
      SELECT * FROM get_evaluation_series_list(
        ${filters},
        page_index => ${query.page}::int,
        page_size  => ${query.page_size}::int
      )`;
    let total_count = Number(rows[0]?.total_count ?? 0);
    if (!rows.length && query.page > 0) {
      // เลยหน้าสุดท้าย: ยังรายงานจำนวนทั้งหมดที่ถูกต้อง
      const [first] = await this.prisma.$queryRaw<{ total_count: bigint }[]>`
        SELECT total_count FROM get_evaluation_series_list(${filters}, page_size => 1)`;
      total_count = Number(first?.total_count ?? 0);
    }
    return ServiceResponse.ok(
      { items: rows.map((row) => this.toModel(row)), total_count },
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
    if (dto.total_rounds !== undefined) {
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
   * สร้างงานประเมินรอบถัดไป (round_no = รอบล่าสุด + 1) โดยคัดลอกผู้ประเมิน
   * ผู้ถูกประเมิน และการตั้งค่าจากรอบล่าสุด ส่วนแบบฟอร์ม/เกณฑ์/ช่วงเวลารับจาก request
   *
   * การแบ่งหัวข้อ (topic split) ไม่ถูกคัดลอก เพราะเกณฑ์ของรอบใหม่เป็นคนละชุด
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

  /** คะแนนรายวงรอบ + คะแนนรวมของผู้ถูกประเมินทุกคนในชุด (หรือคนเดียวเมื่อระบุ targetId) */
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

  private toModel(row: SeriesListRow): EvaluationSeriesModel {
    return {
      id: row.id,
      code: row.code,
      name: row.name,
      description: row.description,
      total_rounds: row.total_rounds,
      score_method: row.score_method,
      course: {
        id: row.course_id,
        code: row.course_code,
        name: row.course_name,
      },
      semester: row.semester_id
        ? { id: row.semester_id, code: null, name: row.semester_name ?? '' }
        : null,
      status: {
        id: row.status_id,
        code: row.status_code,
        name: row.status_name,
      },
      round_count: Number(row.round_count),
      latest_round_no: row.latest_round_no,
      created_by: row.created_by,
      created_at: row.created_at,
      updated_by: row.updated_by,
      updated_at: row.updated_at,
    };
  }

  private async getDetail(id: string): Promise<EvaluationSeriesDetailModel> {
    const row = await this.prisma.evaluation_series.findFirst({
      where: { id, is_active: true },
      select: {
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
            form_versions: {
              select: {
                version_no: true,
                forms: { select: { id: true, code: true, name: true } },
              },
            },
          },
        },
      },
    });
    if (!row) throw new NotFoundException('Evaluation series not found');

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
      latest_round_no: rounds.length
        ? rounds[rounds.length - 1].round_no
        : null,
      created_by: row.created_by,
      created_at: row.created_at,
      updated_by: row.updated_by,
      updated_at: row.updated_at,
      rounds,
    };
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
