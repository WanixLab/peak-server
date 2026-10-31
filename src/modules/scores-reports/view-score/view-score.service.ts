import { Injectable } from '@nestjs/common';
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
}
