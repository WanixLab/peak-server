import { Injectable } from '@nestjs/common';
import { nowLocal } from '../../../common/time.util';
import { ServiceResponse } from '../../../response';
import { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import { ReportAssignmentModel } from '../view-score/entity/score-report.model';
import { ViewScoreService } from '../view-score/view-score.service';
import {
  DashboardFilterQueryDto,
  DashboardPageQueryDto,
} from './dto/dashboard-query.dto';
import {
  DashboardCoursePageModel,
  DashboardFilterOptionsModel,
  DashboardKpiModel,
  DashboardTimelinePageModel,
  DashboardUrgentPageModel,
  DashboardWeeklyPointModel,
  DashboardWorkloadPageModel,
} from './entity/dashboard.model';

const DAY = 86_400_000;
const WEEKS = 8;

const percent = (part: number, whole: number) =>
  whole > 0 ? Math.round((part / whole) * 100) : 0;

/** วันจันทร์ 00:00 ของสัปดาห์ (วันที่ในระบบเป็นเวลาไทยเก็บแบบ UTC จึงใช้ getUTC*) */
function weekStart(date: Date): number {
  const d = new Date(date);
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.getTime();
}

interface AssignmentStat {
  assignment: ReportAssignmentModel;
  total: number;
  completed: number;
  inProgress: number;
  waiting: number;
  pending: number;
  days: number;
}

/**
 * ข้อมูลแต่ละ widget ของแดชบอร์ด แยก endpoint กัน
 * ทุก endpoint ใช้รายงานตามสิทธิ์ชุดเดียวกับ view-score (request ที่ยิงพร้อมกันใช้ผลโหลดร่วมกัน)
 * แล้วคำนวณเฉพาะส่วนที่ widget นั้นต้องใช้; widget ที่แบ่งหน้าส่งกลับเฉพาะหน้าที่ขอ
 */
@Injectable()
export class DashboardWidgetsService {
  constructor(private readonly viewScore: ViewScoreService) {}

  private async assignmentsOf(
    actor: AuthUser,
    filter: DashboardFilterQueryDto,
  ): Promise<ReportAssignmentModel[]> {
    const all = await this.viewScore.reportOf(actor);
    return all.filter(
      (a) =>
        (!filter.faculty_id ||
          a.course.department.faculty_id === filter.faculty_id) &&
        (!filter.status || a.status.code === filter.status) &&
        (!filter.evaluation_type ||
          a.evaluation_type?.toLowerCase() ===
            filter.evaluation_type.toLowerCase()),
    );
  }

  private statsOf(
    assignments: ReportAssignmentModel[],
    now: Date,
  ): AssignmentStat[] {
    return assignments.map((assignment) => {
      let completed = 0;
      let inProgress = 0;
      for (const m of assignment.matches) {
        if (m.task.status.code === 'COMPLETED') completed += 1;
        else if (m.task.status.code === 'IN_PROGRESS') inProgress += 1;
      }
      const total = assignment.matches.length;
      const waiting = total - completed - inProgress;
      return {
        assignment,
        total,
        completed,
        inProgress,
        waiting,
        pending: waiting + inProgress,
        days: Math.ceil(
          (new Date(assignment.due_at).getTime() - now.getTime()) / DAY,
        ),
      };
    });
  }

  private paginate<T>(items: T[], query: DashboardPageQueryDto) {
    const size = query.size;
    const pageCount = Math.max(1, Math.ceil(items.length / size));
    const page = Math.min(query.page, pageCount);
    return {
      items: items.slice((page - 1) * size, page * size),
      total: items.length,
      page,
      size,
    };
  }

  async filterOptions(
    actor: AuthUser,
  ): Promise<ServiceResponse<DashboardFilterOptionsModel>> {
    const all = await this.viewScore.reportOf(actor);
    const faculties = new Map<string, string>();
    for (const a of all) {
      const f = a.course.department.faculty;
      faculties.set(f.id, f.name);
    }
    return ServiceResponse.ok({
      faculties: [...faculties]
        .map(([id, name]) => ({ id, name }))
        .sort((a, b) => a.name.localeCompare(b.name, 'th')),
    });
  }

  async kpis(
    actor: AuthUser,
    filter: DashboardFilterQueryDto,
  ): Promise<ServiceResponse<DashboardKpiModel>> {
    const now = nowLocal();
    const stats = this.statsOf(await this.assignmentsOf(actor, filter), now);
    const sum = (pick: (s: AssignmentStat) => number, rows = stats) =>
      rows.reduce((acc, s) => acc + pick(s), 0);
    // สถานะ CLOSED จาก DB รวมงานที่แค่พ้นกำหนดส่งด้วย — ถ้าใช้สถานะ งานเลยกำหนดจะถูกตัดออกหมดและช่องเลยกำหนดเป็น 0 เสมอ
    // จึงนับเฉพาะงานที่ยังไม่ถูกปิดรับจริง (ปิดผ่านหน้าติดตามแล้วจะมี closed_at)
    const open = stats.filter((s) => !s.assignment.closed_at);
    const total = sum((s) => s.total);
    const completed = sum((s) => s.completed);
    const inProgress = sum((s) => s.inProgress);
    const waiting = sum((s) => s.waiting);
    return ServiceResponse.ok({
      generated_at: now,
      assignment_count: stats.length,
      total,
      completed,
      in_progress: inProgress,
      waiting,
      pending: inProgress + waiting,
      overdue: sum(
        (s) => s.pending,
        open.filter((s) => s.days < 0),
      ),
      due_soon: sum(
        (s) => s.pending,
        open.filter((s) => s.days >= 0 && s.days <= 7),
      ),
      progress: percent(completed, total),
    });
  }

  async weeklyActivity(
    actor: AuthUser,
    filter: DashboardFilterQueryDto,
  ): Promise<ServiceResponse<DashboardWeeklyPointModel[]>> {
    const assignments = await this.assignmentsOf(actor, filter);
    const started = new Map<number, number>();
    const submitted = new Map<number, number>();
    for (const a of assignments) {
      for (const m of a.matches) {
        if (m.task.started_at) {
          const w = weekStart(new Date(m.task.started_at));
          started.set(w, (started.get(w) ?? 0) + 1);
        }
        const sent = m.task.latest_response?.submitted_at;
        if (sent) {
          const w = weekStart(new Date(sent));
          submitted.set(w, (submitted.get(w) ?? 0) + 1);
        }
      }
    }
    const current = weekStart(nowLocal());
    return ServiceResponse.ok(
      Array.from({ length: WEEKS }, (_, i) => {
        const w = current - (WEEKS - 1 - i) * 7 * DAY;
        return {
          week_start: new Date(w),
          started: started.get(w) ?? 0,
          submitted: submitted.get(w) ?? 0,
        };
      }),
    );
  }

  async timeline(
    actor: AuthUser,
    query: DashboardPageQueryDto,
  ): Promise<ServiceResponse<DashboardTimelinePageModel>> {
    const now = nowLocal();
    const stats = this.statsOf(await this.assignmentsOf(actor, query), now);
    const sorted = stats.sort(
      (a, b) =>
        new Date(a.assignment.due_at).getTime() -
        new Date(b.assignment.due_at).getTime(),
    );
    const starts = sorted.map((s) => new Date(s.assignment.start_at).getTime());
    const ends = sorted.map((s) => new Date(s.assignment.due_at).getTime());
    const paged = this.paginate(sorted, query);
    return ServiceResponse.ok({
      ...paged,
      items: paged.items.map((s) => ({
        id: s.assignment.id,
        title: s.assignment.title,
        course_code: s.assignment.course.course_code,
        status_code: s.assignment.status.code,
        start_at: s.assignment.start_at,
        due_at: s.assignment.due_at,
        days: s.days,
      })),
      range_start: starts.length ? new Date(Math.min(...starts)) : null,
      range_end: ends.length ? new Date(Math.max(...ends)) : null,
      now,
    });
  }

  async urgent(
    actor: AuthUser,
    query: DashboardPageQueryDto,
  ): Promise<ServiceResponse<DashboardUrgentPageModel>> {
    const stats = this.statsOf(
      await this.assignmentsOf(actor, query),
      nowLocal(),
    )
      .filter((s) => s.pending > 0 && s.assignment.status.code !== 'CLOSED')
      .sort((a, b) => a.days - b.days || b.pending - a.pending);
    const paged = this.paginate(stats, query);
    return ServiceResponse.ok({
      ...paged,
      items: paged.items.map((s) => ({
        id: s.assignment.id,
        title: s.assignment.title,
        course_code: s.assignment.course.course_code,
        days: s.days,
        total: s.total,
        completed: s.completed,
        pending: s.pending,
      })),
    });
  }

  async courseProgress(
    actor: AuthUser,
    query: DashboardPageQueryDto,
  ): Promise<ServiceResponse<DashboardCoursePageModel>> {
    const stats = this.statsOf(
      await this.assignmentsOf(actor, query),
      nowLocal(),
    );
    const courses = new Map<
      string,
      {
        course_id: string;
        course_code: string;
        course_name: string;
        total: number;
        completed: number;
      }
    >();
    for (const s of stats) {
      const c = courses.get(s.assignment.course_id) ?? {
        course_id: s.assignment.course_id,
        course_code: s.assignment.course.course_code,
        course_name: s.assignment.course.name,
        total: 0,
        completed: 0,
      };
      c.total += s.total;
      c.completed += s.completed;
      courses.set(s.assignment.course_id, c);
    }
    const rows = [...courses.values()]
      .map((c) => ({ ...c, percent: percent(c.completed, c.total) }))
      .sort(
        (a, b) =>
          a.percent - b.percent || a.course_code.localeCompare(b.course_code),
      );
    return ServiceResponse.ok(this.paginate(rows, query));
  }

  async evaluatorWorkload(
    actor: AuthUser,
    query: DashboardPageQueryDto,
  ): Promise<ServiceResponse<DashboardWorkloadPageModel>> {
    const assignments = await this.assignmentsOf(actor, query);
    const loads = new Map<
      string,
      {
        user_id: string;
        name: string;
        waiting: number;
        in_progress: number;
        completed: number;
      }
    >();
    for (const a of assignments) {
      for (const m of a.matches) {
        const row = loads.get(m.evaluator.user_id) ?? {
          user_id: m.evaluator.user_id,
          name: m.evaluator.user.name,
          waiting: 0,
          in_progress: 0,
          completed: 0,
        };
        if (m.task.status.code === 'COMPLETED') row.completed += 1;
        else if (m.task.status.code === 'IN_PROGRESS') row.in_progress += 1;
        else row.waiting += 1;
        loads.set(m.evaluator.user_id, row);
      }
    }
    // แสดงเฉพาะคนที่ยังมีงานค้าง และเรียงตามงานค้าง ไม่นับงานที่เสร็จแล้ว
    const rows = [...loads.values()]
      .filter((r) => r.waiting + r.in_progress > 0)
      .sort((a, b) => b.waiting + b.in_progress - (a.waiting + a.in_progress));
    return ServiceResponse.ok({
      ...this.paginate(rows, query),
      max: rows.reduce(
        (m, r) => Math.max(m, r.waiting + r.in_progress + r.completed),
        0,
      ),
    });
  }
}
