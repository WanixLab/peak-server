import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { MENU_ACTION, MENU_PATH } from '../../../constants';
import { ApiServiceResponse } from '../../../response';
import { CurrentUser } from '../../authentication/auth/decorators/current-user.decorator';
import type { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import { RequireMenuPermission } from '../../authentication/auth/decorators/require-menu-permission.decorator';
import { JwtAuthGuard } from '../../authentication/auth/guards/jwt-auth.guard';
import { MenuPermissionGuard } from '../../authentication/auth/guards/menu-permission.guard';
import { ListMyTasksDto } from './dto/list-my-tasks.dto';
import { ListEvaluationHistoryDto } from './dto/list-evaluation-history.dto';
import { SaveMyEvaluationResponseDto } from './dto/save-my-evaluation-response.dto';
import { EvaluationHistoryDetailDto } from './dto/evaluation-history-detail.dto';
import {
  EvaluationHistoryDetailModel,
  EvaluationHistoryModel,
} from './entity/evaluation-history.model';
import {
  MyEvaluationsModel,
  PagedMyEvaluationsModel,
  MyEvaluationTaskModel,
} from './entity/my-evaluation.model';
import { EvaluationService } from './evaluation.service';
import { Audit } from '../../activity-logs/audit-log/decorators/audit.decorator';
import { AUDIT_EVENT } from '../../../constants';

@ApiTags('evaluation')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, MenuPermissionGuard)
@Controller('evaluation')
export class EvaluationController {
  constructor(private readonly evaluationService: EvaluationService) {}

  /** ประวัติการประเมินที่ส่งแล้ว (ผู้ดูแลระบบเห็นทั้งหมด) — หน้า evaluation/history */
  @Get('history')
  @RequireMenuPermission(MENU_PATH.EVALUATION_HISTORY, MENU_ACTION.VIEW)
  @ApiServiceResponse(EvaluationHistoryModel)
  findHistory(
    @Query() query: ListEvaluationHistoryDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.evaluationService.findHistory(query, actor);
  }

  /** หน้า evaluation/history/view/:id — คำตอบของครั้งที่เลือก + ครั้งอื่น ๆ + ผู้ประเมินคนอื่น + ก่อนหน้า/ถัดไป */
  @Get('history/:id/detail')
  @RequireMenuPermission(MENU_PATH.EVALUATION_HISTORY, MENU_ACTION.VIEW)
  @ApiServiceResponse(EvaluationHistoryDetailModel)
  findHistoryDetail(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: EvaluationHistoryDetailDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.evaluationService.findHistoryDetail(id, query, actor);
  }

  @Get('history/:id')
  @RequireMenuPermission(MENU_PATH.EVALUATION_HISTORY, MENU_ACTION.VIEW)
  findHistoryOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.evaluationService.findHistoryOne(id, actor);
  }

  /** งานประเมินของผู้ใช้ที่ login อยู่ (ผู้ดูแลระบบเห็นทุกงาน) — หน้า evaluation/my-evaluations */
  @Get('my-tasks')
  @RequireMenuPermission(MENU_PATH.MY_EVALUATIONS, MENU_ACTION.VIEW)
  @ApiServiceResponse(PagedMyEvaluationsModel)
  findMine(@Query() query: ListMyTasksDto, @CurrentUser() actor: AuthUser) {
    return this.evaluationService.findMine(query, actor);
  }

  /** งานเดียว — หน้าทำแบบประเมิน evaluation/my-evaluations/:id */
  @Get('my-tasks/:id')
  @RequireMenuPermission(MENU_PATH.MY_EVALUATIONS, MENU_ACTION.VIEW)
  @ApiServiceResponse(MyEvaluationsModel)
  findMineOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.evaluationService.findMineOne(id, actor);
  }

  /** บันทึกร่าง (submit=false) หรือส่งการประเมิน (submit=true) — เฉพาะงานที่ตัวเองเป็นผู้ประเมิน */
  @Put('my-tasks/:id/response')
  @Audit(AUDIT_EVENT.EVALUATION_RESPONSE_SUBMITTED, { mode: 'errors' })
  @RequireMenuPermission(MENU_PATH.MY_EVALUATIONS, MENU_ACTION.MANAGE)
  @ApiServiceResponse(MyEvaluationTaskModel)
  saveResponse(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SaveMyEvaluationResponseDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.evaluationService.saveResponse(id, dto, actor);
  }
}
