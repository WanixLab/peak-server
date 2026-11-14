import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { MENU_ACTION, MENU_PATH } from '../../../constants';
import { ApiServiceResponse } from '../../../response';
import { CurrentUser } from '../../authentication/auth/decorators/current-user.decorator';
import type { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import { RequireMenuPermission } from '../../authentication/auth/decorators/require-menu-permission.decorator';
import { JwtAuthGuard } from '../../authentication/auth/guards/jwt-auth.guard';
import { MenuPermissionGuard } from '../../authentication/auth/guards/menu-permission.guard';
import { ScoreReportModel } from '../view-score/entity/score-report.model';
import { ViewScoreService } from '../view-score/view-score.service';
import { DashboardService } from './dashboard.service';
import { DashboardWidgetsService } from './dashboard-widgets.service';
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
import { MyScoresModel } from './entity/my-score.model';

@ApiTags('dashboard')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, MenuPermissionGuard)
@Controller('dashboard')
export class DashboardController {
  constructor(
    private readonly viewScoreService: ViewScoreService,
    private readonly dashboardService: DashboardService,
    private readonly widgets: DashboardWidgetsService,
  ) {}

  // ─── widget ของแดชบอร์ด: แต่ละกราฟ/การ์ดมี endpoint ของตัวเอง ───

  @Get('filter-options')
  @RequireMenuPermission(MENU_PATH.DASHBOARD, MENU_ACTION.VIEW)
  @ApiServiceResponse(DashboardFilterOptionsModel)
  filterOptions(@CurrentUser() actor: AuthUser) {
    return this.widgets.filterOptions(actor);
  }

  /** การ์ด KPI และโดนัทสถานะงาน */
  @Get('kpis')
  @RequireMenuPermission(MENU_PATH.DASHBOARD, MENU_ACTION.VIEW)
  @ApiServiceResponse(DashboardKpiModel)
  kpis(
    @CurrentUser() actor: AuthUser,
    @Query() query: DashboardFilterQueryDto,
  ) {
    return this.widgets.kpis(actor, query);
  }

  @Get('weekly-activity')
  @RequireMenuPermission(MENU_PATH.DASHBOARD, MENU_ACTION.VIEW)
  @ApiServiceResponse(DashboardWeeklyPointModel, { isArray: true })
  weeklyActivity(
    @CurrentUser() actor: AuthUser,
    @Query() query: DashboardFilterQueryDto,
  ) {
    return this.widgets.weeklyActivity(actor, query);
  }

  @Get('timeline')
  @RequireMenuPermission(MENU_PATH.DASHBOARD, MENU_ACTION.VIEW)
  @ApiServiceResponse(DashboardTimelinePageModel)
  timeline(
    @CurrentUser() actor: AuthUser,
    @Query() query: DashboardPageQueryDto,
  ) {
    return this.widgets.timeline(actor, query);
  }

  @Get('urgent')
  @RequireMenuPermission(MENU_PATH.DASHBOARD, MENU_ACTION.VIEW)
  @ApiServiceResponse(DashboardUrgentPageModel)
  urgent(
    @CurrentUser() actor: AuthUser,
    @Query() query: DashboardPageQueryDto,
  ) {
    return this.widgets.urgent(actor, query);
  }

  @Get('course-progress')
  @RequireMenuPermission(MENU_PATH.DASHBOARD, MENU_ACTION.VIEW)
  @ApiServiceResponse(DashboardCoursePageModel)
  courseProgress(
    @CurrentUser() actor: AuthUser,
    @Query() query: DashboardPageQueryDto,
  ) {
    return this.widgets.courseProgress(actor, query);
  }

  @Get('evaluator-workload')
  @RequireMenuPermission(MENU_PATH.DASHBOARD, MENU_ACTION.VIEW)
  @ApiServiceResponse(DashboardWorkloadPageModel)
  evaluatorWorkload(
    @CurrentUser() actor: AuthUser,
    @Query() query: DashboardPageQueryDto,
  ) {
    return this.widgets.evaluatorWorkload(actor, query);
  }

  /** ข้อมูลของแดชบอร์ด — ชุดเดียวกับ /view-score/all แต่ตรวจสิทธิ์เมนูแดชบอร์ด */
  @Get('report')
  @RequireMenuPermission(MENU_PATH.DASHBOARD, MENU_ACTION.VIEW)
  @ApiServiceResponse(ScoreReportModel)
  report(@CurrentUser() actor: AuthUser) {
    return this.viewScoreService.findAll(actor);
  }

  /** ผลการประเมินของตัวเองและกลุ่มที่เป็นสมาชิก — หน้า score/my-scores */
  @Get('my-scores')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiServiceResponse(MyScoresModel)
  findMyScores(@CurrentUser() actor: AuthUser) {
    return this.dashboardService.findMyScores(actor);
  }
}
