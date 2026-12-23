import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ApiPaginatedResponse } from '../../../common/dto/pagination.dto';
import { MENU_ACTION, MENU_PATH } from '../../../constants';
import { ApiServiceResponse } from '../../../response';
import { CurrentUser } from '../../authentication/auth/decorators/current-user.decorator';
import type { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import { RequireMenuPermission } from '../../authentication/auth/decorators/require-menu-permission.decorator';
import { JwtAuthGuard } from '../../authentication/auth/guards/jwt-auth.guard';
import { MenuPermissionGuard } from '../../authentication/auth/guards/menu-permission.guard';
import { CreatedEvaluatorAssignmentModel } from '../evaluator-assignment/entity/evaluator-assignment.model';
import { CreateEvaluationSeriesDto } from './dto/create-evaluation-series.dto';
import { CreateNextRoundDto } from './dto/create-next-round.dto';
import { ListEvaluationSeriesDto } from './dto/list-evaluation-series.dto';
import { UpdateEvaluationSeriesDto } from './dto/update-evaluation-series.dto';
import {
  EvaluationSeriesDetailModel,
  SeriesTargetScoreModel,
} from './entity/evaluation-series.model';
import { AccessScopeService } from '../../authentication/access/access-scope.service';
import { EvaluationSeriesService } from './evaluation-series.service';
import { Audit } from '../../activity-logs/audit-log/decorators/audit.decorator';
import { AUDIT_EVENT } from '../../../constants';

// ชุดการประเมินหลายครั้ง — จัดการผ่านสิทธิ์เมนูมอบหมายการประเมิน, ดูคะแนนผ่านสิทธิ์เมนูดูคะแนน
@ApiTags('evaluation-series')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, MenuPermissionGuard)
@Controller('evaluation-series')
export class EvaluationSeriesController {
  constructor(
    private readonly seriesService: EvaluationSeriesService,
    private readonly access: AccessScopeService,
  ) {}

  @Get()
  @RequireMenuPermission(MENU_PATH.EVALUATION_ASSIGNMENT, MENU_ACTION.VIEW)
  @ApiPaginatedResponse(EvaluationSeriesDetailModel)
  async findAll(
    @Query() query: ListEvaluationSeriesDto,
    @CurrentUser() actor: AuthUser,
  ) {
    // เห็นเฉพาะชุดในขอบเขต (ผู้ดูแลระบบ = ทุกชุด)
    const scope = await this.access.scopeOf(actor);
    return this.seriesService.findAll(query, this.access.seriesWhere(scope));
  }

  @Get(':id')
  @RequireMenuPermission(MENU_PATH.EVALUATION_ASSIGNMENT, MENU_ACTION.VIEW)
  @ApiServiceResponse(EvaluationSeriesDetailModel)
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.access.assertSeries(id, actor);
    return this.seriesService.findOne(id);
  }

  /** คะแนนรายครั้ง + คะแนนรวมของผู้ถูกประเมินทุกคนในชุด */
  @Get(':id/scores')
  @RequireMenuPermission(MENU_PATH.VIEW_SCORES, MENU_ACTION.VIEW)
  @ApiServiceResponse(SeriesTargetScoreModel, { isArray: true })
  async findScores(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.access.assertSeries(id, actor);
    return this.seriesService.findScores(id);
  }

  /** คะแนนของผู้ถูกประเมินคนเดียว — targetId = students.id หรือ groups.id */
  @Get(':id/scores/:targetId')
  @RequireMenuPermission(MENU_PATH.VIEW_SCORES, MENU_ACTION.VIEW)
  @ApiServiceResponse(SeriesTargetScoreModel, { isArray: true })
  async findTargetScores(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('targetId', ParseUUIDPipe) targetId: string,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.access.assertSeries(id, actor);
    return this.seriesService.findScores(id, targetId);
  }

  @Post()
  @Audit(AUDIT_EVENT.EVALUATION_SERIES_CREATED, { mode: 'errors' })
  @RequireMenuPermission(MENU_PATH.EVALUATION_ASSIGNMENT, MENU_ACTION.MANAGE)
  @ApiServiceResponse(EvaluationSeriesDetailModel)
  async create(
    @Body() dto: CreateEvaluationSeriesDto,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.access.assertCourse(dto.course_id, actor);
    return this.seriesService.create(dto, actor);
  }

  /** สร้างงานประเมินครั้งถัดไป โดยคัดลอกผู้ประเมิน/ผู้ถูกประเมินจากครั้งล่าสุด */
  @Post(':id/next-round')
  @Audit(AUDIT_EVENT.EVALUATION_SERIES_NEXT_ROUND)
  @RequireMenuPermission(MENU_PATH.EVALUATION_ASSIGNMENT, MENU_ACTION.MANAGE)
  @ApiServiceResponse(CreatedEvaluatorAssignmentModel)
  async createNextRound(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateNextRoundDto,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.access.assertSeries(id, actor);
    return this.seriesService.createNextRound(id, dto, actor);
  }

  @Patch(':id')
  @Audit(AUDIT_EVENT.EVALUATION_SERIES_UPDATED, { mode: 'errors' })
  @RequireMenuPermission(MENU_PATH.EVALUATION_ASSIGNMENT, MENU_ACTION.MANAGE)
  @ApiServiceResponse(EvaluationSeriesDetailModel)
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateEvaluationSeriesDto,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.access.assertSeries(id, actor);
    return this.seriesService.update(id, dto, actor);
  }

  @Delete(':id')
  @Audit(AUDIT_EVENT.EVALUATION_SERIES_DELETED, { mode: 'errors' })
  @RequireMenuPermission(MENU_PATH.EVALUATION_ASSIGNMENT, MENU_ACTION.MANAGE)
  @ApiOkResponse({ description: 'Evaluation series deleted successfully' })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.access.assertSeries(id, actor);
    return this.seriesService.remove(id, actor);
  }
}
