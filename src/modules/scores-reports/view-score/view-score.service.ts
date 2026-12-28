import { findTeamMembers } from '../../academic-data/group/team-members';
import { ListTeamMembersDto } from '../../academic-data/group/dto/list-team-members.dto';
import { PagedTeamMembersModel } from '../../academic-data/group/entity/team-member.model';
import { ListTargetEvaluatorsDto } from './dto/list-target-evaluators.dto';
import { PagedReportMatchesModel } from './entity/score-report.model';
import { Injectable, NotFoundException } from '@nestjs/common';
import { nowLocal } from '../../../common/time.util';
import { PrismaService } from '../../../database/prisma.service';
import { ServiceResponse } from '../../../response';
import { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import { AccessScopeService } from '../../authentication/access/access-scope.service';
import {
  ReportAssignmentModel,
  ScoreReportModel,
  SeriesTargetReportModel,
  ViewScoreResultsModel,
  ReportMatchModel,
} from './entity/score-report.model';
import { toReportAssignment } from './mapper/score-report.mapper';
import {
  ReportAssignmentFnRow,
  ReportMatchFnRow,
  ReportTargetFnRow,
  scoreReportExtraSelect,
} from './select/score-report.select';
import { ViewScoreSummaryQueryDto } from './dto/view-score-summary-query.dto';
import { ViewScoreResultsQueryDto } from './dto/view-score-results-query.dto';
import {
  ViewScoreDetailModel,
  ViewScoreItemModel,
  ViewScoreSummaryModel,
  ViewScoresModel,
} from './entity/view-score.model';
import {
  filterViewScoreItems,
  resultStateOf,
  toViewScoreSummary,
} from './mapper/view-score-summary.mapper';
import {
  termOf,
  toScoreExportRows,
  toViewScoreDetail,
  toViewScoreItem,
} from './mapper/view-score.mapper';
import {
  semesterSelect as viewSemesterSelect,
  viewTargetDetailSelect,
  viewTargetSelect,
  viewTargetWhere,
} from './select/view-score.select';
import { ExportMyScoreDto } from './dto/export-my-score.dto';
import { ExportDocument } from './export/export-document';
import { MY_EXPORT_SECTIONS, toMyScoreDocument } from './my-score-export-file';
import { toScoreDocument, type ExportOptions } from './view-score-export-file';

/** ประเภทผู้ใช้ที่เห็นผลของทุกงาน (ตรงกับหน้าประวัติการประเมิน) */

/**
 * รายงานคะแนน — ไม่แบ่งหน้า เพราะหน้าบ้านคำนวณสรุป/กราฟจากทั้งชุดตามตัวกรอง
 * และจำนวนงานประเมินจำกัดตามขอบเขตของผู้ใช้
 */
@Injectable()
export class ViewScoreService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessScopeService,
  ) {}

  /**
   * ผลของผู้ใช้ที่ login (ตัวเอง + กลุ่มที่เป็นสมาชิก) — หน้า "คะแนนของฉัน"
   * ตัดเป้าหมายอื่นในงานเดียวกันออก และไม่เปิดชื่อผู้ประเมินของงานแบบไม่เปิดเผยตัวตน
   */
  async findMine(actor: AuthUser): Promise<ServiceResponse<ScoreReportModel>> {
    return this.ok(await this.mineOf(actor));
  }

  /** ผลของตัวเองหลังใช้กฎประกาศผลและไม่เปิดเผยตัวตนแล้ว — ใช้ทั้งหน้าเว็บและไฟล์ส่งออก */
  private async mineOf(actor: AuthUser): Promise<ReportAssignmentModel[]> {
    const userId = actor.userId;
    const assignments = await this.load({ targetUserId: userId }, true);

    return assignments.flatMap((assignment) => {
      const targets = assignment.targets.filter(
        (t) => t.user_id === userId || t.member_user_ids.includes(userId),
      );
      if (targets.length === 0) return [];
      const ids = new Set(targets.map((t) => t.id));
      // ยังไม่ประกาศผล -> ผู้ถูกประเมินเห็นแค่ว่าใครส่งแล้ว ไม่เห็นคะแนน/คำตอบ/ผลสรุป
      const released = assignment.results_released_at != null;
      const matches = assignment.matches.filter((m) =>
        ids.has(m.assignment_target_id),
      );
      return [
        {
          ...assignment,
          targets,
          matches: released ? matches : matches.map(withoutScores),
          results: released
            ? assignment.results.filter((r) => ids.has(r.assignment_target_id))
            : [],
        },
      ];
    });
  }

  /**
   * ผลของทุกเป้าหมาย — หน้า "ดูผลคะแนน" และแดชบอร์ด
   *  - ผู้ดูแลระบบ: ทุกงาน ครบทุกอย่าง
   *  - ผู้สร้างงาน: งานของตัวเอง ครบทุกอย่าง
   *  - ผู้ประเมินทั่วไป: เฉพาะคู่ที่ตัวเองประเมิน ไม่เห็นผู้ประเมินคนอื่น
   *    (ชื่อ / คะแนน / คำตอบ) และไม่เห็นผลสรุปของเป้าหมาย — กันการเปิดเผยตัวตน
   *    ในงานแบบไม่เปิดเผยชื่อ และไม่ให้เพื่อนเห็นผลของกันและกัน
   */
  async findAll(actor: AuthUser): Promise<ServiceResponse<ScoreReportModel>> {
    return this.ok(await this.reportOf(actor));
  }

  /**
   * รายงานที่ผู้ใช้เห็น — request ที่ยิงพร้อมกัน (summary + results ของหน้าเดียวกัน)
   * ใช้ผลโหลดชุดเดียวกัน ไม่ query ซ้ำ; โหลดเสร็จก็ลบทิ้ง จึงไม่มีข้อมูลค้าง
   */
  reportOf(actor: AuthUser): Promise<ReportAssignmentModel[]> {
    return this.shared(this.inflightReports, actor.userId, () =>
      this.loadReport(actor),
    );
  }

  private readonly inflightReports = new Map<
    string,
    Promise<ReportAssignmentModel[]>
  >();
  private readonly inflightItems = new Map<
    string,
    Promise<{ items: ViewScoreItemModel[]; report: ReportAssignmentModel[] }>
  >();

  private shared<T>(
    cache: Map<string, Promise<T>>,
    key: string,
    load: () => Promise<T>,
  ): Promise<T> {
    const pending = cache.get(key);
    if (pending) return pending;
    const next = load().finally(() => cache.delete(key));
    cache.set(key, next);
    return next;
  }

  private async loadReport(actor: AuthUser): Promise<ReportAssignmentModel[]> {
    const scope = await this.access.scopeOf(actor);
    if (scope.isAdmin) return this.load({}, false);

    // มีขอบเขตภาควิชา -> ต้องโหลดทุกงานแล้วคัด (function ฝั่ง DB กรองได้แค่ผู้สร้าง/ผู้ประเมิน)
    const [assignments, inScope] = await Promise.all([
      scope.departmentIds.length
        ? this.load({}, false)
        : this.load(
            { evaluatorUserId: actor.userId, createdBy: actor.username },
            false,
          ),
      this.access.assignmentIdsInScope(scope),
    ]);
    // งานในขอบเขต (สร้างเอง/ภาควิชาที่ดูแล) เห็นครบทุกอย่าง
    const owned = inScope ?? new Set<string>();

    return assignments.flatMap((assignment) => {
      if (owned.has(assignment.id)) return [assignment];
      const matches = assignment.matches.filter(
        (m) => m.evaluator.user_id === actor.userId,
      );
      if (matches.length === 0) return [];
      const targetIds = new Set(matches.map((m) => m.assignment_target_id));
      return [
        {
          ...assignment,
          targets: assignment.targets.filter((t) => targetIds.has(t.id)),
          matches,
          results: [],
        },
      ];
    });
  }

  // ==========================================================================
  // helpers
  // ==========================================================================

  /**
   * รายงานของงานประเมินตามตัวกรอง — ใช้ function ใน DB:
   * get_score_report_assignment_list / _target_list / _match_list
   * ส่วนที่ function ไม่มี (ครั้งที่, ช่องในแบบฟอร์ม, ผลสรุป, สมาชิกทีม) ดึงด้วย Prisma
   */
  private async load(
    filter: {
      /** งานที่ผู้ใช้นี้เป็นเป้าหมาย (ตัวเอง หรือกลุ่มที่เป็นสมาชิก) */
      targetUserId?: string;
      /** งานที่ผู้ใช้นี้เป็นผู้ประเมิน — รวมกับ createdBy แบบ "หรือ" */
      evaluatorUserId?: string;
      /** งานที่ผู้ใช้นี้สร้าง (username) */
      createdBy?: string;
    },
    hideAnonymousEvaluators: boolean,
  ): Promise<ReportAssignmentModel[]> {
    const rows = await this.prisma.$queryRaw<ReportAssignmentFnRow[]>`
      SELECT * FROM get_score_report_assignment_list(
        filter_target_user_id    => ${filter.targetUserId ?? null}::uuid,
        filter_evaluator_user_id => ${filter.evaluatorUserId ?? null}::uuid,
        filter_created_by        => ${filter.createdBy ?? null}::varchar
      )`;
    if (!rows.length) return [];

    const ids = rows.map((row) => row.id);
    const [rawTargets, matches, extras] = await Promise.all([
      this.prisma.$queryRaw<ReportTargetFnRow[]>`
        SELECT * FROM get_score_report_target_list(${ids}::uuid[])`,
      this.prisma.$queryRaw<ReportMatchFnRow[]>`
        SELECT * FROM get_score_report_match_list(${ids}::uuid[])`,
      this.prisma.evaluation_assignments.findMany({
        where: { id: { in: ids } },
        select: scoreReportExtraSelect,
      }),
    ]);

    const targets = await this.withUserTargetNames(rawTargets);
    const extraOf = new Map(extras.map((extra) => [extra.id, extra]));
    const targetsOf = groupBy(targets, (t) => t.assignment_id);
    const matchesOf = groupBy(matches, (m) => m.assignment_id);
    return rows.map((assignment) =>
      toReportAssignment(
        {
          assignment,
          extra: extraOf.get(assignment.id),
          targets: targetsOf.get(assignment.id) ?? [],
          matches: matchesOf.get(assignment.id) ?? [],
        },
        hideAnonymousEvaluators,
      ),
    );
  }

  private ok(
    assignments: ReportAssignmentModel[],
  ): ServiceResponse<ScoreReportModel> {
    return ServiceResponse.ok(
      { generated_at: nowLocal(), assignments },
      'Score report retrieved successfully',
    );
  }

  ping(): ServiceResponse<string> {
    return ServiceResponse.ok('view-score service is alive');
  }

  /**
   * ผู้ถูกประเมินที่ผู้ใช้เห็นใน /view-score/all (assignment_targets.id) พร้อมคู่ประเมินที่เห็น
   * และเห็นผลสรุปหรือไม่ — ผู้ประเมินทั่วไปเห็นเฉพาะคู่ที่ตัวเองประเมิน และไม่เห็นผลสรุป
   */
  private visibleTargets(
    report: ReportAssignmentModel[],
  ): Map<string, { matchIds: Set<string>; withResult: boolean }> {
    const visible = new Map<
      string,
      { matchIds: Set<string>; withResult: boolean }
    >();
    for (const assignment of report) {
      for (const target of assignment.targets) {
        visible.set(target.id, {
          matchIds: new Set(
            assignment.matches
              .filter((m) => m.assignment_target_id === target.id)
              .map((m) => m.id),
          ),
          withResult: assignment.results.some(
            (r) => r.assignment_target_id === target.id,
          ),
        });
      }
    }
    return visible;
  }

  /**
   * ผลการประเมินของผู้ถูกประเมินทุกรายการ (หนึ่งแถวต่อผู้ถูกประเมินในแต่ละงาน)
   * — กรอง / สรุป / วาดกราฟฝั่ง client
   */
  async findList(actor: AuthUser): Promise<ServiceResponse<ViewScoresModel>> {
    // สิทธิ์เดียวกับ /view-score/all
    const items = await this.visibleItems(actor);
    items.sort(
      (a, b) =>
        Date.parse(String(b.assignment.due_at)) -
        Date.parse(String(a.assignment.due_at)),
    );
    return ServiceResponse.ok({ items }, 'Scores retrieved successfully');
  }

  /**
   * ตัวเลขสรุปและข้อมูลกราฟของหน้า score/view-scores — คิดจากแถวที่ผ่านตัวกรอง
   * (การกระจายคะแนนพร้อมรายวิชาในแต่ละช่วง, ช่วงที่มากที่สุด, คะแนนเฉลี่ยรายวิชา)
   */
  async findSummary(
    query: ViewScoreSummaryQueryDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<ViewScoreSummaryModel>> {
    const items = filterViewScoreItems(await this.visibleItems(actor), query);
    return ServiceResponse.ok(
      toViewScoreSummary(items),
      'Score summary retrieved successfully',
    );
  }

  /**
   * แถวของตารางที่ผู้ใช้เห็นใน /view-score/all (ยังไม่กรอง) — ผู้ประเมินทั่วไปเห็นเฉพาะคู่ของตัวเอง
   * และไม่เห็นผลสรุป ใช้ร่วมกันระหว่างตัวเลขสรุป ตาราง และการส่งออก
   */
  private async visibleItems(actor: AuthUser): Promise<ViewScoreItemModel[]> {
    return (await this.visibleItemsWithReport(actor)).items;
  }

  private visibleItemsWithReport(
    actor: AuthUser,
  ): Promise<{ items: ViewScoreItemModel[]; report: ReportAssignmentModel[] }> {
    return this.shared(this.inflightItems, actor.userId, async () => {
      const report = await this.reportOf(actor);
      return { items: await this.itemsOf(report), report };
    });
  }

  private async itemsOf(
    report: ReportAssignmentModel[],
  ): Promise<ViewScoreItemModel[]> {
    const visible = this.visibleTargets(report);
    const rows = await this.prisma.assignment_targets.findMany({
      where: { ...viewTargetWhere, id: { in: [...visible.keys()] } },
      select: viewTargetSelect,
    });
    const now = nowLocal();
    return rows.map((row) => {
      const item = toViewScoreItem(row, now);
      const scope = visible.get(item.target.id)!;
      return {
        ...item,
        evaluators: item.evaluators.filter((e) =>
          scope.matchIds.has(e.match_id),
        ),
        result: scope.withResult ? item.result : null,
      };
    });
  }

  /**
   * ตารางหน้า score/view-scores ทีละหน้า — กรองและเรียงที่ server
   * ส่งรายงาน (รูปแบบเดียวกับ /view-score/all) เฉพาะผู้ถูกประเมินในหน้านี้ + ลำดับแถว
   */
  async findResults(
    query: ViewScoreResultsQueryDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<ViewScoreResultsModel>> {
    const { items: all, report } = await this.visibleItemsWithReport(actor);
    const items = filterViewScoreItems(all, query);
    const dir = query.sort_dir === 'asc' ? 1 : -1;
    const key = sortKeyOf(query.sort_field ?? 'score');
    const sorted = [...items].sort((a, b) => {
      const x = key(a);
      const y = key(b);
      // ค่าว่างอยู่ท้ายเสมอ
      if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
      return (
        (typeof x === 'number' && typeof y === 'number'
          ? x - y
          : String(x).localeCompare(String(y), 'th')) * dir
      );
    });
    const page = sorted.slice(
      query.page * query.page_size,
      (query.page + 1) * query.page_size,
    );
    const pageTargets = new Set(page.map((item) => item.target.id));

    const assignments = report
      .filter((assignment) =>
        assignment.targets.some((t) => pageTargets.has(t.id)),
      )
      .map((assignment) => ({
        ...assignment,
        targets: assignment.targets.filter((t) => pageTargets.has(t.id)),
        matches: assignment.matches.filter((m) =>
          pageTargets.has(m.assignment_target_id),
        ),
        results: assignment.results.filter((r) =>
          pageTargets.has(r.assignment_target_id),
        ),
      }));

    const faculties = new Map<string, { id: string; name: string }>();
    const courses = new Map<
      string,
      { id: string; course_code: string; name: string }
    >();
    const types = new Set<string>();
    for (const item of all) {
      const course = item.assignment.course;
      faculties.set(course.faculty.id, {
        id: course.faculty.id,
        name: course.faculty.name,
      });
      courses.set(course.id, {
        id: course.id,
        course_code: course.course_code,
        name: course.name,
      });
      types.add(item.assignment.evaluation_type);
    }

    return ServiceResponse.ok(
      {
        generated_at: nowLocal(),
        assignments,
        rows: page.map((item) => ({
          assignment_id: item.assignment.id,
          target_id: item.target.id,
        })),
        total_count: items.length,
        filter_options: {
          faculties: [...faculties.values()].sort((a, b) =>
            a.name.localeCompare(b.name, 'th'),
          ),
          courses: [...courses.values()].sort((a, b) =>
            a.course_code.localeCompare(b.course_code),
          ),
          evaluation_types: [...types],
        },
      },
      'Score results retrieved successfully',
    );
  }

  /** รายงานของผู้ถูกประเมินรายการเดียว — หน้ารายละเอียด score/view-scores/view/:id (สิทธิ์เดียวกับ /all) */
  async findReportOf(
    targetId: string,
    actor: AuthUser,
  ): Promise<ServiceResponse<ScoreReportModel>> {
    const report = (await this.findAll(actor)).data?.assignments ?? [];
    const assignment = report.find((a) =>
      a.targets.some((t) => t.id === targetId),
    );
    if (!assignment) throw new NotFoundException('Score result not found');
    return this.ok([
      {
        ...assignment,
        targets: assignment.targets.filter((t) => t.id === targetId),
        matches: assignment.matches.filter(
          (m) => m.assignment_target_id === targetId,
        ),
        results: assignment.results.filter(
          (r) => r.assignment_target_id === targetId,
        ),
      },
    ]);
  }

  /** ผู้ประเมินของผู้ถูกประเมินหนึ่งราย ทีละหน้า — เห็นเท่ากับหน้ารายละเอียด */
  async findTargetEvaluators(
    targetId: string,
    query: ListTargetEvaluatorsDto,
    actor: AuthUser,
    mine: boolean,
  ): Promise<ServiceResponse<PagedReportMatchesModel>> {
    const { assignment } = await this.visibleTarget(targetId, actor, mine);
    const matches = assignment.matches.filter(
      (m) =>
        m.assignment_target_id === targetId &&
        (!query.match_id || m.id === query.match_id) &&
        (!query.status ||
          (query.status === 'submitted') ===
            Boolean(m.task.latest_response?.submitted_at)),
    );
    const start = query.page * query.page_size;
    return ServiceResponse.ok(
      {
        items: matches.slice(start, start + query.page_size),
        total_count: matches.length,
      },
      'Target evaluators retrieved successfully',
    );
  }

  /** สมาชิกทีมของผู้ถูกประเมินที่เป็นกลุ่ม ทีละหน้า */
  async findTargetTeamMembers(
    targetId: string,
    query: ListTeamMembersDto,
    actor: AuthUser,
    mine: boolean,
  ): Promise<ServiceResponse<PagedTeamMembersModel>> {
    const { assignment, target } = await this.visibleTarget(
      targetId,
      actor,
      mine,
    );
    if (!target.group_id) throw new NotFoundException('Target is not a group');
    return ServiceResponse.ok(
      await findTeamMembers(
        this.prisma,
        target.group_id,
        assignment.course_id,
        query,
      ),
      'Team members retrieved successfully',
    );
  }

  /** ผู้ถูกประเมิน (assignment_targets.id) ที่ผู้ใช้มีสิทธิ์ดู — mine = หน้าคะแนนของฉัน */
  private async visibleTarget(
    targetId: string,
    actor: AuthUser,
    mine: boolean,
  ) {
    const report = mine
      ? ((await this.findMine(actor)).data?.assignments ?? [])
      : await this.reportOf(actor);
    for (const assignment of report) {
      const target = assignment.targets.find((t) => t.id === targetId);
      if (target) return { assignment, target };
    }
    throw new NotFoundException('Score result not found');
  }

  /**
   * งานทุกครั้งในชุดของผู้ถูกประเมินหนึ่งราย พร้อมคะแนนรายหัวข้อ ไว้เทียบแต่ละครั้ง
   * — หน้า score/view-scores/view/series/:id/:entityId (entityId = students.id / groups.id / users.id)
   */
  async findSeriesTarget(
    seriesId: string,
    entityId: string,
    actor: AuthUser,
  ): Promise<ServiceResponse<SeriesTargetReportModel>> {
    await this.access.assertSeries(seriesId, actor);
    const assignments = (await this.reportOf(actor)).flatMap((assignment) => {
      if (assignment.series?.id !== seriesId) return [];
      const targets = assignment.targets.filter(
        (t) => t.entity_id === entityId,
      );
      if (!targets.length) return [];
      const ids = new Set(targets.map((t) => t.id));
      return [
        {
          ...assignment,
          targets,
          matches: assignment.matches.filter((m) =>
            ids.has(m.assignment_target_id),
          ),
          results: assignment.results.filter((r) =>
            ids.has(r.assignment_target_id),
          ),
        },
      ];
    });
    if (!assignments.length) {
      throw new NotFoundException('Target not found in this evaluation series');
    }
    assignments.sort((a, b) => a.series!.round_no - b.series!.round_no);

    const results = await this.prisma.evaluation_results.findMany({
      where: {
        id: { in: assignments.flatMap((a) => a.results.map((r) => r.id)) },
      },
      select: {
        assignment_id: true,
        evaluation_result_details: {
          where: { is_active: true, rubric_criteria_id: { not: null } },
          select: {
            score: true,
            max_score: true,
            rubric_criteria: { select: { label: true, sort_order: true } },
          },
        },
      },
    });
    return ServiceResponse.ok(
      {
        generated_at: nowLocal(),
        assignments,
        round_criteria: results.map((result) => ({
          assignment_id: result.assignment_id,
          criteria: result.evaluation_result_details
            .sort(
              (a, b) =>
                a.rubric_criteria!.sort_order - b.rubric_criteria!.sort_order,
            )
            .map((d) => ({
              label: d.rubric_criteria!.label,
              score: d.score == null ? null : Number(d.score),
              max_score: d.max_score == null ? null : Number(d.max_score),
            })),
        })),
      },
      'Series target report retrieved successfully',
    );
  }

  /** รายงานผลของผู้ใช้ที่ login — ข้อมูลชุดเดียวกับหน้า score/my-scores */
  async exportMyDocument(
    actor: AuthUser,
    dto: ExportMyScoreDto,
    limit?: number,
  ) {
    const [assignments, user] = await Promise.all([
      this.mineOf(actor),
      this.prisma.user.findUnique({
        where: { id: actor.userId },
        select: {
          name: true,
          students: { select: { student_code: true, is_active: true } },
        },
      }),
    ]);
    return toMyScoreDocument({
      assignments,
      profile: {
        name: user?.name || actor.username,
        code: user?.students?.is_active ? user.students.student_code : null,
      },
      filters: dto,
      sections: dto.sections ?? [...MY_EXPORT_SECTIONS],
      includeAnswers: dto.include_answers ?? false,
      exportedAt: nowLocal(),
      limit,
    });
  }

  /** ชื่อผู้ออกเอกสารบนหัวรายงาน */
  async exporterName(actor: AuthUser): Promise<string> {
    const user = await this.prisma.user.findUnique({
      where: { id: actor.userId },
      select: { name: true },
    });
    return user?.name || actor.username;
  }

  /** คำตอบรายข้อของผู้ถูกประเมิน 1 รายการ (assignment_targets.id) */
  async findDetail(
    targetId: string,
    actor: AuthUser,
  ): Promise<ServiceResponse<ViewScoreDetailModel>> {
    if (!this.visibleTargets(await this.reportOf(actor)).has(targetId)) {
      throw new NotFoundException('Assignment target not found');
    }
    const row = await this.prisma.assignment_targets.findFirst({
      where: { ...viewTargetWhere, id: targetId },
      select: viewTargetDetailSelect,
    });
    if (!row) throw new NotFoundException('Assignment target not found');

    return ServiceResponse.ok(
      toViewScoreDetail(row),
      'Score detail retrieved successfully',
    );
  }

  /**
   * เอกสารผลการประเมินของผู้ถูกประเมินที่เลือก — ใช้สร้างไฟล์ Excel / PDF และตัวอย่าง
   * — สรุปรายผู้ถูกประเมิน + รายผู้ประเมินพร้อมคะแนนจริง คำตอบรายข้อ และเทอม
   * limit = จำนวนผู้ถูกประเมินที่ใส่ในตาราง (ตัวอย่าง) ตัวเลขสรุปยังคิดจากทุกรายการ
   */
  async exportDocument(
    actor: AuthUser,
    filters: ViewScoreSummaryQueryDto & { target_ids?: string[] },
    options: ExportOptions,
    limit?: number,
  ): Promise<{ document: ExportDocument; total: number; shown: number }> {
    // ส่งออกได้เฉพาะสิ่งที่ผู้ใช้เห็นใน /view-score/all — กฎสิทธิ์เดียวกับตาราง
    const [visible, semesters, exportedBy] = await Promise.all([
      this.visibleItems(actor),
      this.prisma.semesters.findMany({
        where: { is_active: true, academic_years: { is_active: true } },
        select: viewSemesterSelect,
      }),
      this.exporterName(actor),
    ]);
    const wanted = filters.target_ids ? new Set(filters.target_ids) : null;
    const all = (
      wanted
        ? visible.filter((item) => wanted.has(item.target.id))
        : filterViewScoreItems(visible, filters)
    )
      // งานที่ครบกำหนดล่าสุดก่อน, ผู้ถูกประเมินของงานเดียวกันอยู่ติดกันเรียงตามชื่อ
      .sort(
        (a, b) =>
          b.assignment.due_at.getTime() - a.assignment.due_at.getTime() ||
          a.assignment.id.localeCompare(b.assignment.id) ||
          a.target.name.localeCompare(b.target.name, 'th'),
      )
      .map((item) => ({
        item,
        term: termOf(item.assignment.start_at, semesters),
      }));
    const items = all.slice(0, limit);
    // คำตอบรายข้อโหลดเฉพาะเมื่อเลือกส่วน "รายผู้ประเมิน"
    const detailRows = options.sheets.includes('evaluators')
      ? await this.prisma.assignment_targets.findMany({
          where: {
            ...viewTargetWhere,
            id: { in: items.map(({ item }) => item.target.id) },
          },
          select: viewTargetDetailSelect,
        })
      : [];
    const detailOf = new Map(
      detailRows.map((row) => [row.id, toViewScoreDetail(row)]),
    );
    const evaluatorRows = items.flatMap(({ item, term }) => {
      const detail = detailOf.get(item.target.id);
      return detail ? toScoreExportRows(item, detail, term) : [];
    });

    return {
      document: toScoreDocument({
        items,
        evaluatorRows,
        summary: toViewScoreSummary(all.map(({ item }) => item)),
        filters,
        exportedAt: nowLocal(),
        exportedBy,
        options,
      }),
      total: all.length,
      shown: items.length,
    };
  }

  /**
   * get_score_report_target_list() รู้จักแค่นิสิต/กลุ่ม — target แบบผู้ใช้
   * (target_type = 'user') เติม entity_id/ชื่อ/username จากตาราง users
   */
  private async withUserTargetNames(
    targets: ReportTargetFnRow[],
  ): Promise<ReportTargetFnRow[]> {
    const userTargets = targets.filter((t) => t.target_type === 'user');
    if (!userTargets.length) return targets;
    const rows = await this.prisma.assignment_targets.findMany({
      where: { id: { in: userTargets.map((t) => t.id) } },
      select: {
        id: true,
        users: { select: { id: true, name: true, username: true } },
      },
    });
    const userOf = new Map(rows.map((row) => [row.id, row.users]));
    return targets.map((t) => {
      const user = t.target_type === 'user' ? userOf.get(t.id) : null;
      return user
        ? { ...t, entity_id: user.id, name: user.name, code: user.username }
        : t;
    });
  }
}

/** ค่าที่ใช้เรียงตารางตามหัวคอลัมน์ */
function sortKeyOf(
  field: string,
): (item: ViewScoreItemModel) => string | number | null {
  switch (field) {
    case 'target':
      return (item) => item.target.name;
    case 'course':
      return (item) =>
        `${item.assignment.course.course_code} ${item.assignment.title}`;
    case 'evaluationType':
      return (item) => item.assignment.evaluation_type;
    case 'progress':
      return (item) =>
        item.evaluators.length
          ? item.evaluators.filter((e) => e.submitted_at).length /
            item.evaluators.length
          : 0;
    case 'resultState':
      return (item) => resultStateOf(item);
    default:
      return (item) => item.result?.score_percent ?? null;
  }
}

/** จัดกลุ่มแถวตาม key โดยคงลำดับเดิม */
function groupBy<T>(rows: T[], keyOf: (row: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const key = keyOf(row);
    const list = map.get(key);
    if (list) list.push(row);
    else map.set(key, [row]);
  }
  return map;
}

/** ตัดคะแนนและคำตอบออกจากคู่ประเมิน (ใช้ก่อนประกาศผล) */
function withoutScores(match: ReportMatchModel): ReportMatchModel {
  const response = match.task.latest_response;
  return {
    ...match,
    task: {
      ...match.task,
      latest_response: response && {
        ...response,
        answers: [],
        total_score: null,
        max_score: null,
        score_percent: null,
        is_passed: null,
      },
    },
  };
}
