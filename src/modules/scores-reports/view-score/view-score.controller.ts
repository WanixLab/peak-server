import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { MENU_ACTION, MENU_PATH } from '../../../constants';
import { ApiServiceResponse } from '../../../response';
import { CurrentUser } from '../../authentication/auth/decorators/current-user.decorator';
import type { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import { RequireMenuPermission } from '../../authentication/auth/decorators/require-menu-permission.decorator';
import { JwtAuthGuard } from '../../authentication/auth/guards/jwt-auth.guard';
import { MenuPermissionGuard } from '../../authentication/auth/guards/menu-permission.guard';
import { ScoreReportModel } from './entity/score-report.model';
import { ViewScoreService } from './view-score.service';

@ApiTags('view-score')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, MenuPermissionGuard)
@Controller('view-score')
export class ViewScoreController {
  constructor(private readonly viewScoreService: ViewScoreService) {}

  /** ผลการประเมินของผู้ใช้ที่ login (ตัวเอง + กลุ่มที่เป็นสมาชิก) — หน้า score/my-scores */
  @Get('my')
  @RequireMenuPermission(MENU_PATH.MY_SCORES, MENU_ACTION.VIEW)
  @ApiServiceResponse(ScoreReportModel)
  findMine(@CurrentUser() actor: AuthUser) {
    return this.viewScoreService.findMine(actor);
  }

  /** ผลการประเมินทุกเป้าหมายในขอบเขตของผู้ใช้ — หน้า score/view-scores และ score/export */
  @Get('all')
  @RequireMenuPermission(MENU_PATH.VIEW_SCORES, MENU_ACTION.VIEW)
  @ApiServiceResponse(ScoreReportModel)
  findAll(@CurrentUser() actor: AuthUser) {
    return this.viewScoreService.findAll(actor);
  }
}
