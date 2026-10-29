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
import { ListEvaluationHistoryDto } from './dto/list-evaluation-history.dto';
import { SaveMyEvaluationResponseDto } from './dto/save-my-evaluation-response.dto';
import { EvaluationHistoryModel } from './entity/evaluation-history.model';
import {
  MyEvaluationsModel,
  MyEvaluationTaskModel,
} from './entity/my-evaluation.model';
import { EvaluationService } from './evaluation.service';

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

  /** งานประเมินของผู้ใช้ที่ login อยู่ (ผู้ดูแลระบบเห็นทุกงาน) — หน้า evaluation/my-evaluations */
  @Get('my-tasks')
  @RequireMenuPermission(MENU_PATH.MY_EVALUATIONS, MENU_ACTION.VIEW)
  @ApiServiceResponse(MyEvaluationsModel)
  findMine(@CurrentUser() actor: AuthUser) {
    return this.evaluationService.findMine(actor);
  }

  /** บันทึกร่าง (submit=false) หรือส่งการประเมิน (submit=true) — เฉพาะงานที่ตัวเองเป็นผู้ประเมิน */
  @Put('my-tasks/:id/response')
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
