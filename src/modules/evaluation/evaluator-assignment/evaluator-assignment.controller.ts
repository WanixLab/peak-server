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
import { ApiPaginatedResponse } from '../../../common/dto/pagination.dto';
import { MENU_ACTION, MENU_PATH } from '../../../constants';
import { ApiServiceResponse } from '../../../response';
import { CurrentUser } from '../../authentication/auth/decorators/current-user.decorator';
import type { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import { RequireMenuPermission } from '../../authentication/auth/decorators/require-menu-permission.decorator';
import { JwtAuthGuard } from '../../authentication/auth/guards/jwt-auth.guard';
import { MenuPermissionGuard } from '../../authentication/auth/guards/menu-permission.guard';
import { CreateEvaluatorAssignmentDto } from './dto/create-evaluator-assignment.dto';
import { ListAssignmentCandidatesDto } from './dto/list-assignment-candidates.dto';
import { ListEvaluatorAssignmentsDto } from './dto/list-evaluator-assignments.dto';
import { UpdateEvaluatorAssignmentDto } from './dto/update-evaluator-assignment.dto';
import {
  AssignmentCandidatesModel,
  AssignmentFormOptionModel,
  AssignmentResultRowModel,
  CreatedEvaluatorAssignmentModel,
  EvaluatorAssignmentModel,
} from './entity/evaluator-assignment.model';
import { EvaluatorAssignmentService } from './evaluator-assignment.service';
import { Audit } from '../../activity-logs/audit-log/decorators/audit.decorator';
import { AUDIT_EVENT } from '../../../constants';

@ApiTags('evaluator-assignment')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, MenuPermissionGuard)
@Controller('evaluator-assignment')
export class EvaluatorAssignmentController {
  constructor(
    private readonly evaluatorAssignmentService: EvaluatorAssignmentService,
  ) {}

  /** รายการการมอบหมาย สำหรับหน้า evaluation/assignment */
  @Get()
  @RequireMenuPermission(MENU_PATH.EVALUATION_ASSIGNMENT, MENU_ACTION.VIEW)
  @ApiPaginatedResponse(EvaluatorAssignmentModel)
  findAll(@Query() query: ListEvaluatorAssignmentsDto) {
    return this.evaluatorAssignmentService.findAll(query);
  }

  /** แบบฟอร์ม (เวอร์ชันเผยแพร่ล่าสุด) + เกณฑ์ให้คะแนน สำหรับขั้นที่ 1 */
  @Get('options')
  @RequireMenuPermission(MENU_PATH.EVALUATION_ASSIGNMENT, MENU_ACTION.VIEW)
  @ApiServiceResponse(AssignmentFormOptionModel, { isArray: true })
  findOptions() {
    return this.evaluatorAssignmentService.findOptions();
  }

  /** ผู้ประเมิน / ผู้ถูกประเมินของรายวิชา สำหรับขั้นที่ 2 */
  @Get('candidates')
  @RequireMenuPermission(MENU_PATH.EVALUATION_ASSIGNMENT, MENU_ACTION.VIEW)
  @ApiServiceResponse(AssignmentCandidatesModel)
  findCandidates(@Query() query: ListAssignmentCandidatesDto) {
    return this.evaluatorAssignmentService.findCandidates(query);
  }

  @Get(':id')
  @RequireMenuPermission(MENU_PATH.EVALUATION_ASSIGNMENT, MENU_ACTION.VIEW)
  @ApiServiceResponse(EvaluatorAssignmentModel)
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.evaluatorAssignmentService.findOne(id);
  }

  @Get(':id/results')
  @RequireMenuPermission(MENU_PATH.EVALUATION_ASSIGNMENT, MENU_ACTION.VIEW)
  @ApiServiceResponse(AssignmentResultRowModel, { isArray: true })
  findResults(@Param('id', ParseUUIDPipe) id: string) {
    return this.evaluatorAssignmentService.findResults(id);
  }

  @Post()
  @Audit(AUDIT_EVENT.EVALUATION_ASSIGNMENT_CREATED, { mode: 'errors' })
  @RequireMenuPermission(MENU_PATH.EVALUATION_ASSIGNMENT, MENU_ACTION.MANAGE)
  @ApiServiceResponse(CreatedEvaluatorAssignmentModel)
  create(
    @Body() dto: CreateEvaluatorAssignmentDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.evaluatorAssignmentService.create(dto, actor);
  }

  @Put(':id')
  @Audit(AUDIT_EVENT.EVALUATION_ASSIGNMENT_UPDATED, { mode: 'errors' })
  @RequireMenuPermission(MENU_PATH.EVALUATION_ASSIGNMENT, MENU_ACTION.MANAGE)
  @ApiServiceResponse(EvaluatorAssignmentModel)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateEvaluatorAssignmentDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.evaluatorAssignmentService.update(id, dto, actor);
  }

  @Delete(':id')
  @Audit(AUDIT_EVENT.EVALUATION_ASSIGNMENT_DELETED, { mode: 'errors' })
  @RequireMenuPermission(MENU_PATH.EVALUATION_ASSIGNMENT, MENU_ACTION.MANAGE)
  @ApiOkResponse({ description: 'Evaluation assignment deleted successfully' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.evaluatorAssignmentService.remove(id, actor);
  }
}
