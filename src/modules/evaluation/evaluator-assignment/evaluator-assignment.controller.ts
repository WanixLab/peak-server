import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import {
  ApiPaginatedResponse,
  PaginationQueryDto,
} from '../../../common/dto/pagination.dto';
import { MENU_ACTION, MENU_PATH } from '../../../constants';
import { ApiServiceResponse } from '../../../response';
import { CurrentUser } from '../../authentication/auth/decorators/current-user.decorator';
import type { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import { RequireMenuPermission } from '../../authentication/auth/decorators/require-menu-permission.decorator';
import { JwtAuthGuard } from '../../authentication/auth/guards/jwt-auth.guard';
import { MenuPermissionGuard } from '../../authentication/auth/guards/menu-permission.guard';
import { CreateEvaluatorAssignmentDto } from './dto/create-evaluator-assignment.dto';
import { ListAssignmentCandidatesDto } from './dto/list-assignment-candidates.dto';
import { ListCandidatePageDto } from './dto/list-candidate-page.dto';
import { ListEvaluatorAssignmentsDto } from './dto/list-evaluator-assignments.dto';
import { UpdateEvaluatorAssignmentDto } from './dto/update-evaluator-assignment.dto';
import {
  AssignmentCandidatesModel,
  AssignmentEvaluatorCandidateModel,
  AssignmentTargetCandidateModel,
  AssignmentFormOptionModel,
  AssignmentPersonModel,
  AssignmentResultRowModel,
  AssignmentTargetEvaluationsModel,
  CreatedEvaluatorAssignmentModel,
  EvaluatorAssignmentModel,
} from './entity/evaluator-assignment.model';
import { EvaluatorAssignmentService } from './evaluator-assignment.service';
import { AccessScopeService } from '../../authentication/access/access-scope.service';
import { Audit } from '../../activity-logs/audit-log/decorators/audit.decorator';
import { AUDIT_EVENT } from '../../../constants';

@ApiTags('evaluator-assignment')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, MenuPermissionGuard)
@Controller('evaluator-assignment')
export class EvaluatorAssignmentController {
  constructor(
    private readonly evaluatorAssignmentService: EvaluatorAssignmentService,
    private readonly access: AccessScopeService,
  ) {}

  /** รายการการมอบหมาย สำหรับหน้า evaluation/assignment */
  @Get()
  @RequireMenuPermission(MENU_PATH.EVALUATION_ASSIGNMENT, MENU_ACTION.VIEW)
  @ApiPaginatedResponse(EvaluatorAssignmentModel)
  async findAll(
    @Query() query: ListEvaluatorAssignmentsDto,
    @CurrentUser() actor: AuthUser,
  ) {
    // เห็นเฉพาะงานในขอบเขต (ผู้ดูแลระบบ = ทุกงาน)
    const scope = await this.access.scopeOf(actor);
    return this.evaluatorAssignmentService.findAll(
      query,
      this.access.assignmentWhere(scope),
    );
  }

  /** แบบฟอร์ม (เวอร์ชันเผยแพร่ล่าสุด) + เกณฑ์ให้คะแนน สำหรับขั้นที่ 1 */
  @Get('options')
  @RequireMenuPermission(MENU_PATH.EVALUATION_ASSIGNMENT, MENU_ACTION.VIEW)
  @ApiServiceResponse(AssignmentFormOptionModel, { isArray: true })
  findOptions() {
    return this.evaluatorAssignmentService.findOptions();
  }

  /** ผู้ประเมินที่เลือกได้ แบบแบ่งหน้า (ตารางในขั้นที่ 2) */
  @Get('candidates/evaluators')
  @RequireMenuPermission(MENU_PATH.EVALUATION_ASSIGNMENT, MENU_ACTION.VIEW)
  @ApiPaginatedResponse(AssignmentEvaluatorCandidateModel)
  async findEvaluatorCandidates(
    @Query() query: ListCandidatePageDto,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.access.assertCourse(query.course_id, actor);
    return this.evaluatorAssignmentService.findEvaluatorCandidates(
      query,
      await this.access.academicScope(actor),
    );
  }

  /** ผู้ถูกประเมินของรายวิชา แบบแบ่งหน้า (ตารางในขั้นที่ 2) */
  @Get('candidates/targets')
  @RequireMenuPermission(MENU_PATH.EVALUATION_ASSIGNMENT, MENU_ACTION.VIEW)
  @ApiPaginatedResponse(AssignmentTargetCandidateModel)
  async findTargetCandidates(
    @Query() query: ListCandidatePageDto,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.access.assertCourse(query.course_id, actor);
    return this.evaluatorAssignmentService.findTargetCandidates(
      query,
      await this.access.academicScope(actor),
    );
  }

  /** ผู้ประเมิน / ผู้ถูกประเมินของรายวิชา สำหรับขั้นที่ 2 */
  @Get('candidates')
  @RequireMenuPermission(MENU_PATH.EVALUATION_ASSIGNMENT, MENU_ACTION.VIEW)
  @ApiServiceResponse(AssignmentCandidatesModel)
  async findCandidates(
    @Query() query: ListAssignmentCandidatesDto,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.access.assertCourse(query.course_id, actor);
    return this.evaluatorAssignmentService.findCandidates(
      query,
      await this.access.academicScope(actor),
    );
  }

  @Get(':id')
  @RequireMenuPermission(MENU_PATH.EVALUATION_ASSIGNMENT, MENU_ACTION.VIEW)
  @ApiServiceResponse(EvaluatorAssignmentModel)
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.access.assertAssignment(id, actor);
    return this.evaluatorAssignmentService.findOne(id);
  }

  /** ผู้ประเมินของการมอบหมาย ทีละหน้า */
  @Get(':id/evaluators')
  @RequireMenuPermission(MENU_PATH.EVALUATION_ASSIGNMENT, MENU_ACTION.VIEW)
  @ApiPaginatedResponse(AssignmentPersonModel)
  async findEvaluators(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: PaginationQueryDto,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.access.assertAssignment(id, actor);
    return this.evaluatorAssignmentService.findEvaluators(id, query);
  }

  /** ผู้ถูกประเมินของการมอบหมาย ทีละหน้า */
  @Get(':id/targets')
  @RequireMenuPermission(MENU_PATH.EVALUATION_ASSIGNMENT, MENU_ACTION.VIEW)
  @ApiPaginatedResponse(AssignmentPersonModel)
  async findTargets(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: PaginationQueryDto,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.access.assertAssignment(id, actor);
    return this.evaluatorAssignmentService.findTargets(id, query);
  }

  @Get(':id/results')
  @RequireMenuPermission(MENU_PATH.EVALUATION_ASSIGNMENT, MENU_ACTION.VIEW)
  @ApiServiceResponse(AssignmentResultRowModel, { isArray: true })
  async findResults(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.access.assertAssignment(id, actor);
    return this.evaluatorAssignmentService.findResults(id);
  }

  /** ผลรายคนสำหรับหน้าแสดงผล — คะแนนสรุป คำตอบ และความคิดเห็นของผู้ประเมินทุกคน */
  @Get(':id/targets/:targetId/evaluations')
  @RequireMenuPermission(MENU_PATH.EVALUATION_ASSIGNMENT, MENU_ACTION.VIEW)
  @ApiServiceResponse(AssignmentTargetEvaluationsModel)
  async findTargetEvaluations(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('targetId', ParseUUIDPipe) targetId: string,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.access.assertAssignment(id, actor);
    return this.evaluatorAssignmentService.findTargetEvaluations(
      id,
      targetId,
      actor,
    );
  }

  @Post()
  @Audit(AUDIT_EVENT.EVALUATION_ASSIGNMENT_CREATED, { mode: 'errors' })
  @RequireMenuPermission(MENU_PATH.EVALUATION_ASSIGNMENT, MENU_ACTION.MANAGE)
  @ApiServiceResponse(CreatedEvaluatorAssignmentModel)
  async create(
    @Body() dto: CreateEvaluatorAssignmentDto,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.access.assertCourse(dto.course_id, actor);
    return this.evaluatorAssignmentService.create(dto, actor);
  }

  @Put(':id')
  @Audit(AUDIT_EVENT.EVALUATION_ASSIGNMENT_UPDATED, { mode: 'errors' })
  @RequireMenuPermission(MENU_PATH.EVALUATION_ASSIGNMENT, MENU_ACTION.MANAGE)
  @ApiServiceResponse(EvaluatorAssignmentModel)
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateEvaluatorAssignmentDto,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.access.assertAssignment(id, actor);
    await this.access.assertCourse(dto.course_id, actor);
    return this.evaluatorAssignmentService.update(id, dto, actor);
  }

  @Delete(':id')
  @Audit(AUDIT_EVENT.EVALUATION_ASSIGNMENT_DELETED, { mode: 'errors' })
  @RequireMenuPermission(MENU_PATH.EVALUATION_ASSIGNMENT, MENU_ACTION.MANAGE)
  @ApiOkResponse({ description: 'Evaluation assignment deleted successfully' })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.access.assertAssignment(id, actor);
    return this.evaluatorAssignmentService.remove(id, actor);
  }
}
