import { Controller, Get, UseGuards } from '@nestjs/common';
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
import { MyScoresModel } from './entity/my-score.model';

@ApiTags('dashboard')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, MenuPermissionGuard)
@Controller('dashboard')
export class DashboardController {
  constructor(
    private readonly viewScoreService: ViewScoreService,
    private readonly dashboardService: DashboardService,
  ) {}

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
