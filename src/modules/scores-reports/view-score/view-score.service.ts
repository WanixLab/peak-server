import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { nowLocal } from '../../../common/time.util';
import { PrismaService } from '../../../database/prisma.service';
import { ServiceResponse } from '../../../response';
import { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import {
  ReportAssignmentModel,
  ScoreReportModel,
} from './entity/score-report.model';
import { toReportAssignment } from './mapper/score-report.mapper';
import {
  scoreReportSelect,
  semesterSelect,
} from './select/score-report.select';
import { ViewScoreSummaryQueryDto } from './dto/view-score-summary-query.dto';
import {
  ScoreExportModel,
  ViewScoreDetailModel,
  ViewScoreSummaryModel,
  ViewScoresModel,
} from './entity/view-score.model';
import {
  filterViewScoreItems,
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
import {
  buildViewScoreExportFile,
  type ExportOptions,
} from './view-score-export-file';

/** ประเภทผู้ใช้ที่เห็นผลของทุกงาน (ตรงกับหน้าประวัติการประเมิน) */
const SEE_ALL_USER_TYPES = new Set(['ADMIN', 'SYSTEM_MANAGER']);

/**
 * รายงานคะแนน — ไม่แบ่งหน้า เพราะหน้าบ้านคำนวณสรุป/กราฟจากทั้งชุดตามตัวกรอง
 * และจำนวนงานประเมินจำกัดตามขอบเขตของผู้ใช้
 */
@Injectable()
export class ViewScoreService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * ผลของผู้ใช้ที่ login (ตัวเอง + กลุ่มที่เป็นสมาชิก) — หน้า "คะแนนของฉัน"
   * ตัดเป้าหมายอื่นในงานเดียวกันออก และไม่เปิดชื่อผู้ประเมินของงานแบบไม่เปิดเผยตัวตน
   */
  async findMine(actor: AuthUser): Promise<ServiceResponse<ScoreReportModel>> {
    const userId = actor.userId;
    const assignments = await this.load(
      {
        assignment_targets: {
          some: {
            is_active: true,
            OR: [
              { students: { user_id: userId } },
              {
                groups: {
                  group_members: { some: { user_id: userId, is_active: true } },
                },
              },
            ],
          },
        },
      },
      true,
    );

    const mine = assignments.flatMap((assignment) => {
      const targets = assignment.targets.filter(
        (t) => t.user_id === userId || t.member_user_ids.includes(userId),
      );
      if (targets.length === 0) return [];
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
    return this.ok(mine);
  }

  /**
   * ผลของทุกเป้าหมาย — หน้า "ดูผลคะแนน", "ส่งออกรายงาน" และแดชบอร์ด
   *  - ผู้ดูแลระบบ: ทุกงาน ครบทุกอย่าง
   *  - ผู้สร้างงาน: งานของตัวเอง ครบทุกอย่าง
   *  - ผู้ประเมินทั่วไป: เฉพาะคู่ที่ตัวเองประเมิน ไม่เห็นผู้ประเมินคนอื่น
   *    (ชื่อ / คะแนน / คำตอบ) และไม่เห็นผลสรุปของเป้าหมาย — กันการเปิดเผยตัวตน
   *    ในงานแบบไม่เปิดเผยชื่อ และไม่ให้เพื่อนเห็นผลของกันและกัน
   */
  async findAll(actor: AuthUser): Promise<ServiceResponse<ScoreReportModel>> {
    if (await this.seesAll(actor.userId)) {
      return this.ok(await this.load({}, false));
    }

    const [assignments, created] = await Promise.all([
      this.load(
        {
          OR: [
            { created_by: actor.username },
            {
              assignment_evaluators: {
                some: { user_id: actor.userId, is_active: true },
              },
            },
          ],
        },
        false,
      ),
      this.prisma.evaluation_assignments.findMany({
        where: { created_by: actor.username, is_active: true },
        select: { id: true },
      }),
    ]);
    const owned = new Set(created.map((a) => a.id));

    return this.ok(
      assignments.flatMap((assignment) => {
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
      }),
    );
  }

  // ==========================================================================
  // helpers
  // ==========================================================================

  private async load(
    where: Prisma.evaluation_assignmentsWhereInput,
    hideAnonymousEvaluators: boolean,
  ): Promise<ReportAssignmentModel[]> {
    const [rows, semesters] = await Promise.all([
      this.prisma.evaluation_assignments.findMany({
        where: {
          is_active: true,
          courses: { is_active: true },
          ...where,
        },
        orderBy: [{ due_at: 'desc' }, { created_at: 'desc' }],
        select: scoreReportSelect,
      }),
      this.prisma.semesters.findMany({
        where: { is_active: true, academic_years: { is_active: true } },
        orderBy: { start_date: 'asc' },
        select: semesterSelect,
      }),
    ]);
    return rows.map((row) =>
      toReportAssignment(row, { hideAnonymousEvaluators, semesters }),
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

  private async seesAll(userId: string): Promise<boolean> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, is_active: true },
      select: { user_types: { select: { code: true } } },
    });
    return SEE_ALL_USER_TYPES.has(user?.user_types.code.toUpperCase() ?? '');
  }

  ping(): ServiceResponse<string> {
    return ServiceResponse.ok('view-score service is alive');
  }

  /**
   * ผู้ถูกประเมินที่ผู้ใช้เห็นใน /view-score/all (assignment_targets.id) พร้อมคู่ประเมินที่เห็น
   * และเห็นผลสรุปหรือไม่ — ผู้ประเมินทั่วไปเห็นเฉพาะคู่ที่ตัวเองประเมิน และไม่เห็นผลสรุป
   */
  private async visibleTargets(
    actor: AuthUser,
  ): Promise<Map<string, { matchIds: Set<string>; withResult: boolean }>> {
    const visible = new Map<
      string,
      { matchIds: Set<string>; withResult: boolean }
    >();
    for (const assignment of (await this.findAll(actor)).data?.assignments ??
      []) {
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
  async findList(): Promise<ServiceResponse<ViewScoresModel>> {
    const rows = await this.prisma.assignment_targets.findMany({
      where: viewTargetWhere,
      select: viewTargetSelect,
      orderBy: { assignments: { due_at: 'desc' } },
    });

    const now = nowLocal();
    return ServiceResponse.ok(
      { items: rows.map((row) => toViewScoreItem(row, now)) },
      'Scores retrieved successfully',
    );
  }

  /**
   * ตัวเลขสรุปและข้อมูลกราฟของหน้า score/view-scores — คิดจากแถวที่ผ่านตัวกรอง
   * (การกระจายคะแนนพร้อมรายวิชาในแต่ละช่วง, ช่วงที่มากที่สุด, คะแนนเฉลี่ยรายวิชา)
   */
  async findSummary(
    query: ViewScoreSummaryQueryDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<ViewScoreSummaryModel>> {
    // คิดเฉพาะสิ่งที่ผู้ใช้เห็นใน /view-score/all — ตัวเลขตรงกับตาราง
    const visible = await this.visibleTargets(actor);
    const rows = await this.prisma.assignment_targets.findMany({
      where: { ...viewTargetWhere, id: { in: [...visible.keys()] } },
      select: viewTargetSelect,
    });

    const now = nowLocal();
    const items = filterViewScoreItems(
      rows.map((row) => {
        const item = toViewScoreItem(row, now);
        const scope = visible.get(item.target.id)!;
        return {
          ...item,
          evaluators: item.evaluators.filter((e) =>
            scope.matchIds.has(e.match_id),
          ),
          result: scope.withResult ? item.result : null,
        };
      }),
      query,
    );
    return ServiceResponse.ok(
      toViewScoreSummary(items),
      'Score summary retrieved successfully',
    );
  }

  /** คำตอบรายข้อของผู้ถูกประเมิน 1 รายการ (assignment_targets.id) */
  async findDetail(
    targetId: string,
  ): Promise<ServiceResponse<ViewScoreDetailModel>> {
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
   * ข้อมูลหน้าส่งออกรายงาน — หนึ่งแถวต่อผู้ประเมินแต่ละคนของผู้ถูกประเมินทุกรายการ
   * พร้อมคะแนนจริง คำตอบรายข้อ และเทอม — สรุปรายผู้ถูกประเมิน/รายวิชาทำฝั่ง client
   */
  async findExport(): Promise<ServiceResponse<ScoreExportModel>> {
    const [rows, detailRows, semesters] = await Promise.all([
      this.prisma.assignment_targets.findMany({
        where: viewTargetWhere,
        select: viewTargetSelect,
        orderBy: { assignments: { due_at: 'desc' } },
      }),
      this.prisma.assignment_targets.findMany({
        where: viewTargetWhere,
        select: viewTargetDetailSelect,
      }),
      this.prisma.semesters.findMany({
        where: { is_active: true, academic_years: { is_active: true } },
        select: viewSemesterSelect,
      }),
    ]);

    const detailOf = new Map(
      detailRows.map((row) => [row.id, toViewScoreDetail(row)]),
    );
    const now = nowLocal();
    const items = rows.flatMap((row) => {
      const detail = detailOf.get(row.id);
      if (!detail) return [];
      return toScoreExportRows(
        toViewScoreItem(row, now),
        detail,
        termOf(row.assignments.start_at, semesters),
      );
    });

    return ServiceResponse.ok({ items }, 'Score export retrieved successfully');
  }

  /**
   * ไฟล์ผลการประเมิน (.xlsx) ของผู้ถูกประเมินที่เลือก (แถวที่แสดงหลังกรอง)
   * — สรุปรายผู้ถูกประเมิน + รายผู้ประเมินพร้อมคะแนนจริง คำตอบรายข้อ และเทอม
   */
  async exportFile(
    targetIds: string[],
    actor: AuthUser,
    options: ExportOptions,
  ): Promise<Buffer> {
    // ส่งออกได้เฉพาะสิ่งที่ผู้ใช้เห็นใน /view-score/all — กฎสิทธิ์เดียวกัน
    const visible = await this.visibleTargets(actor);
    const allowedIds = targetIds.filter((id) => visible.has(id));
    const where = { ...viewTargetWhere, id: { in: allowedIds } };
    const [rows, detailRows, semesters] = await Promise.all([
      this.prisma.assignment_targets.findMany({
        where,
        select: viewTargetSelect,
        orderBy: { assignments: { due_at: 'desc' } },
      }),
      this.prisma.assignment_targets.findMany({
        where,
        select: viewTargetDetailSelect,
      }),
      this.prisma.semesters.findMany({
        where: { is_active: true, academic_years: { is_active: true } },
        select: viewSemesterSelect,
      }),
    ]);

    const detailOf = new Map(
      detailRows.map((row) => [row.id, toViewScoreDetail(row)]),
    );
    const now = nowLocal();
    const items = rows.map((row) => {
      const item = toViewScoreItem(row, now);
      const scope = visible.get(item.target.id)!;
      return {
        item: {
          ...item,
          evaluators: item.evaluators.filter((e) =>
            scope.matchIds.has(e.match_id),
          ),
          result: scope.withResult ? item.result : null,
        },
        term: termOf(row.assignments.start_at, semesters),
      };
    });
    const evaluatorRows = items.flatMap(({ item, term }) => {
      const detail = detailOf.get(item.target.id);
      return detail ? toScoreExportRows(item, detail, term) : [];
    });

    return buildViewScoreExportFile(items, evaluatorRows, now, options);
  }
}
