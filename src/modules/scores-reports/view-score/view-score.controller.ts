import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import { MENU_ACTION, MENU_PATH } from '../../../constants';
import { ApiServiceResponse } from '../../../response';
import { CurrentUser } from '../../authentication/auth/decorators/current-user.decorator';
import type { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import { RequireMenuPermission } from '../../authentication/auth/decorators/require-menu-permission.decorator';
import { JwtAuthGuard } from '../../authentication/auth/guards/jwt-auth.guard';
import { MenuPermissionGuard } from '../../authentication/auth/guards/menu-permission.guard';
import { ListTeamMembersDto } from '../../academic-data/group/dto/list-team-members.dto';
import { PagedTeamMembersModel } from '../../academic-data/group/entity/team-member.model';
import { ListTargetEvaluatorsDto } from './dto/list-target-evaluators.dto';
import { ExportViewScoreDto } from './dto/export-view-score.dto';
import { ViewScoreResultsQueryDto } from './dto/view-score-results-query.dto';
import { ViewScoreSummaryQueryDto } from './dto/view-score-summary-query.dto';
import {
  ScoreExportModel,
  ViewScoreDetailModel,
  ViewScoreSummaryModel,
  ViewScoresModel,
} from './entity/view-score.model';
import {
  PagedReportMatchesModel,
  ScoreReportModel,
  SeriesTargetReportModel,
  ViewScoreResultsModel,
} from './entity/score-report.model';
import { EXPORT_COLUMN_GROUPS, EXPORT_SHEETS } from './view-score-export-file';
import { ApiPaginatedResponse } from '../../../common/dto/pagination.dto';
import { ListEvaluationSeriesDto } from '../../evaluation/evaluation-series/dto/list-evaluation-series.dto';
import { EvaluationSeriesDetailModel } from '../../evaluation/evaluation-series/entity/evaluation-series.model';
import { EvaluationSeriesService } from '../../evaluation/evaluation-series/evaluation-series.service';
import { nowLocal } from '../../../common/time.util';
import { ExportSeriesDto } from './dto/export-series.dto';
import {
  buildSeriesExportFile,
  SERIES_EXPORT_COLUMNS,
} from './series-export-file';
import { AccessScopeService } from '../../authentication/access/access-scope.service';
import { ViewScoreService } from './view-score.service';
import { FormBuilderService } from '../../form-management/form-builder/form-builder.service';
import { Audit } from '../../activity-logs/audit-log/decorators/audit.decorator';
import { AUDIT_EVENT } from '../../../constants';

@ApiTags('view-score')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, MenuPermissionGuard)
@Controller('view-score')
export class ViewScoreController {
  constructor(
    private readonly viewScoreService: ViewScoreService,
    private readonly seriesService: EvaluationSeriesService,
    private readonly formBuilder: FormBuilderService,
    private readonly access: AccessScopeService,
  ) {}

  /** schema ของ form version ที่งานใช้ — แสดงคำตอบหน้า score/my-scores ให้หน้าตาเหมือน form preview */
  @Get('my/form-versions/:id')
  @RequireMenuPermission(MENU_PATH.MY_SCORES, MENU_ACTION.VIEW)
  findMyFormVersion(@Param('id', ParseUUIDPipe) id: string) {
    return this.formBuilder.getVersion(id);
  }

  /** schema ของ form version ที่งานใช้ — แสดงคำตอบหน้า score/view-scores ให้หน้าตาเหมือน form preview */
  @Get('form-versions/:id')
  @RequireMenuPermission(MENU_PATH.VIEW_SCORES, MENU_ACTION.VIEW)
  findFormVersion(@Param('id', ParseUUIDPipe) id: string) {
    return this.formBuilder.getVersion(id);
  }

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

  /** ผลการประเมินของผู้ถูกประเมินทุกรายการ — หน้า score/view-scores */
  @Get()
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, MenuPermissionGuard)
  @RequireMenuPermission(MENU_PATH.VIEW_SCORES, MENU_ACTION.VIEW)
  @ApiServiceResponse(ViewScoresModel)
  findList(@CurrentUser() actor: AuthUser) {
    return this.viewScoreService.findList(actor);
  }

  /** รายงานของผู้ถูกประเมินรายการเดียว — หน้ารายละเอียดผลการประเมิน (ต้องอยู่ก่อน :targetId) */
  @Get('report/:targetId')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, MenuPermissionGuard)
  @RequireMenuPermission(MENU_PATH.VIEW_SCORES, MENU_ACTION.VIEW)
  @ApiServiceResponse(ScoreReportModel)
  findReportOf(
    @Param('targetId', ParseUUIDPipe) targetId: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.viewScoreService.findReportOf(targetId, actor);
  }

  /** ผู้ประเมินของผู้ถูกประเมินรายการเดียว ทีละหน้า */
  @Get('report/:targetId/evaluators')
  @RequireMenuPermission(MENU_PATH.VIEW_SCORES, MENU_ACTION.VIEW)
  @ApiServiceResponse(PagedReportMatchesModel)
  findTargetEvaluators(
    @Param('targetId', ParseUUIDPipe) targetId: string,
    @Query() query: ListTargetEvaluatorsDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.viewScoreService.findTargetEvaluators(
      targetId,
      query,
      actor,
      false,
    );
  }

  /** สมาชิกทีมของผู้ถูกประเมินรายการเดียว ทีละหน้า */
  @Get('report/:targetId/team-members')
  @RequireMenuPermission(MENU_PATH.VIEW_SCORES, MENU_ACTION.VIEW)
  @ApiServiceResponse(PagedTeamMembersModel)
  findTargetTeamMembers(
    @Param('targetId', ParseUUIDPipe) targetId: string,
    @Query() query: ListTeamMembersDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.viewScoreService.findTargetTeamMembers(
      targetId,
      query,
      actor,
      false,
    );
  }

  /** ผู้ประเมินของผู้ถูกประเมินรายการเดียว ทีละหน้า */
  @Get('my/targets/:targetId/evaluators')
  @RequireMenuPermission(MENU_PATH.MY_SCORES, MENU_ACTION.VIEW)
  @ApiServiceResponse(PagedReportMatchesModel)
  findTargetEvaluatorsMine(
    @Param('targetId', ParseUUIDPipe) targetId: string,
    @Query() query: ListTargetEvaluatorsDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.viewScoreService.findTargetEvaluators(
      targetId,
      query,
      actor,
      true,
    );
  }

  /** สมาชิกทีมของผู้ถูกประเมินรายการเดียว ทีละหน้า */
  @Get('my/targets/:targetId/team-members')
  @RequireMenuPermission(MENU_PATH.MY_SCORES, MENU_ACTION.VIEW)
  @ApiServiceResponse(PagedTeamMembersModel)
  findTargetTeamMembersMine(
    @Param('targetId', ParseUUIDPipe) targetId: string,
    @Query() query: ListTeamMembersDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.viewScoreService.findTargetTeamMembers(
      targetId,
      query,
      actor,
      true,
    );
  }

  /** ตารางผลการประเมินทีละหน้า ตามตัวกรอง/การเรียง — หน้า score/view-scores (ต้องอยู่ก่อน :targetId) */
  @Get('results')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, MenuPermissionGuard)
  @RequireMenuPermission(MENU_PATH.VIEW_SCORES, MENU_ACTION.VIEW)
  @ApiServiceResponse(ViewScoreResultsModel)
  findResults(
    @Query() query: ViewScoreResultsQueryDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.viewScoreService.findResults(query, actor);
  }

  /** ตัวเลขสรุป + ข้อมูลกราฟ ตามตัวกรองของตาราง — หน้า score/view-scores (ต้องอยู่ก่อน :targetId) */
  @Get('summary')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, MenuPermissionGuard)
  @RequireMenuPermission(MENU_PATH.VIEW_SCORES, MENU_ACTION.VIEW)
  @ApiServiceResponse(ViewScoreSummaryModel)
  findSummary(
    @Query() query: ViewScoreSummaryQueryDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.viewScoreService.findSummary(query, actor);
  }

  /** แถวรายผู้ประเมินพร้อมคะแนนจริงและคำตอบรายข้อ — หน้า score/export (ต้องอยู่ก่อน :targetId) */
  @Get('export')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, MenuPermissionGuard)
  @RequireMenuPermission(MENU_PATH.SCORE_EXPORT, MENU_ACTION.VIEW)
  @ApiServiceResponse(ScoreExportModel)
  findExport(@CurrentUser() actor: AuthUser) {
    return this.viewScoreService.findExport(actor);
  }

  /** ไฟล์ผลการประเมิน (.xlsx) ของแถวที่แสดงอยู่หลังกรอง — ปุ่ม "ส่งออก Excel" */
  @Post('export')
  @Audit(AUDIT_EVENT.SCORE_EXPORTED)
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, MenuPermissionGuard)
  @RequireMenuPermission(MENU_PATH.VIEW_SCORES, MENU_ACTION.VIEW)
  @ApiProduces(
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  )
  @ApiOkResponse({ description: 'Evaluation results (.xlsx)' })
  @Header(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  )
  @Header(
    'Content-Disposition',
    'attachment; filename="evaluation-results.xlsx"',
  )
  @Header('Cache-Control', 'no-store')
  async exportFile(
    @Body() dto: ExportViewScoreDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return new StreamableFile(
      await this.viewScoreService.exportFile(
        dto.target_ids ??
          (await this.viewScoreService.targetIdsFor(dto, actor)),
        actor,
        {
          sheets: dto.sheets ?? [...EXPORT_SHEETS],
          columns: dto.columns ?? [...EXPORT_COLUMN_GROUPS],
          includeAnswers: dto.include_answers ?? true,
        },
      ),
    );
  }

  /**
   * ชุดการประเมิน (series) ทุกวิชา — แท็บ "ชุดการประเมิน" ของหน้า score/view-scores (ต้องอยู่ก่อน :targetId)
   * ข้อมูลเดียวกับ GET /evaluation-series แต่ตรวจสิทธิ์เมนูดูผลคะแนน
   * คะแนนรายครั้งของแต่ละชุดใช้ GET /evaluation-series/:id/scores
   */
  @Get('series')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, MenuPermissionGuard)
  @RequireMenuPermission(MENU_PATH.VIEW_SCORES, MENU_ACTION.VIEW)
  @ApiPaginatedResponse(EvaluationSeriesDetailModel)
  async findSeries(
    @Query() query: ListEvaluationSeriesDto,
    @CurrentUser() actor: AuthUser,
  ) {
    // เห็นเฉพาะชุดในขอบเขต (ผู้ดูแลระบบ = ทุกชุด)
    const scope = await this.access.scopeOf(actor);
    return this.seriesService.findAll(query, this.access.seriesWhere(scope));
  }

  /** ผู้ถูกประเมินหนึ่งรายในทุกครั้งของชุด พร้อมคะแนนรายหัวข้อ — หน้าเปรียบเทียบแต่ละครั้ง */
  @Get('series/:id/targets/:entityId')
  @RequireMenuPermission(MENU_PATH.VIEW_SCORES, MENU_ACTION.VIEW)
  @ApiServiceResponse(SeriesTargetReportModel)
  findSeriesTarget(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('entityId', ParseUUIDPipe) entityId: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.viewScoreService.findSeriesTarget(id, entityId, actor);
  }

  /** ไฟล์คะแนนรายครั้งของชุด (.xlsx) — ผู้ถูกประเมินและคอลัมน์ตามที่เลือก */
  @Post('series/:id/export')
  @Audit(AUDIT_EVENT.SERIES_SCORE_EXPORTED)
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, MenuPermissionGuard)
  @RequireMenuPermission(MENU_PATH.VIEW_SCORES, MENU_ACTION.VIEW)
  @ApiProduces(
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  )
  @ApiOkResponse({ description: 'Series round scores (.xlsx)' })
  @Header(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  )
  @Header('Content-Disposition', 'attachment; filename="series-scores.xlsx"')
  @Header('Cache-Control', 'no-store')
  async exportSeries(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ExportSeriesDto,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.access.assertSeries(id, actor);
    const [series, scores] = await Promise.all([
      this.seriesService.findOne(id),
      this.seriesService.findScores(id),
    ]);
    const wanted = dto.target_ids ? new Set(dto.target_ids) : null;
    const targets = (scores.data ?? []).filter(
      (t) => !wanted || wanted.has(t.target_id),
    );
    const detail = series.data!;
    return new StreamableFile(
      await buildSeriesExportFile(
        {
          name: detail.name,
          course: `${detail.course.code ?? ''} ${detail.course.name}`.trim(),
          score_method: detail.score_method,
          total_rounds: detail.total_rounds,
        },
        targets,
        dto.columns ?? [...SERIES_EXPORT_COLUMNS],
        nowLocal(),
      ),
    );
  }

  /** คำตอบรายข้อของผู้ถูกประเมิน (assignment_targets.id) — dialog รายละเอียด */
  @Get(':targetId')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, MenuPermissionGuard)
  @RequireMenuPermission(MENU_PATH.VIEW_SCORES, MENU_ACTION.VIEW)
  @ApiServiceResponse(ViewScoreDetailModel)
  findDetail(
    @Param('targetId', ParseUUIDPipe) targetId: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.viewScoreService.findDetail(targetId, actor);
  }
}
