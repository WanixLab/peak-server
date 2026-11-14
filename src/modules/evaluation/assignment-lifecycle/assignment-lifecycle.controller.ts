import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AUDIT_EVENT, MENU_ACTION, MENU_PATH } from '../../../constants';
import { Audit } from '../../activity-logs/audit-log/decorators/audit.decorator';
import { CurrentUser } from '../../authentication/auth/decorators/current-user.decorator';
import type { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import { RequireMenuPermission } from '../../authentication/auth/decorators/require-menu-permission.decorator';
import { JwtAuthGuard } from '../../authentication/auth/guards/jwt-auth.guard';
import { MenuPermissionGuard } from '../../authentication/auth/guards/menu-permission.guard';
import { AccessScopeService } from '../../authentication/access/access-scope.service';
import { AssignmentLifecycleService } from './assignment-lifecycle.service';
import {
  CreateScoreAppealDto,
  ExtendEvaluatorDto,
  RemindEvaluatorsDto,
  RespondScoreAppealDto,
} from './dto/lifecycle.dto';

const VIEW = [MENU_PATH.EVALUATION_ASSIGNMENT, MENU_ACTION.VIEW] as const;

/** ฝั่งผู้ดูแลงานประเมิน — ต่อท้าย /evaluator-assignment/:id */
@ApiTags('evaluator-assignment')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, MenuPermissionGuard)
@Controller('evaluator-assignment')
export class AssignmentLifecycleController {
  constructor(
    private readonly lifecycle: AssignmentLifecycleService,
    private readonly access: AccessScopeService,
  ) {}

  /** สถานะปิดงวด/ประกาศผล + ความคืบหน้ารายผู้ประเมิน */
  @Get(':id/progress')
  @RequireMenuPermission(...VIEW)
  async progress(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.access.assertAssignment(id, actor);
    return this.lifecycle.getProgress(id);
  }

  @Post(':id/close')
  @Audit(AUDIT_EVENT.EVALUATION_ASSIGNMENT_CLOSED)
  @RequireMenuPermission(MENU_PATH.EVALUATION_ASSIGNMENT, MENU_ACTION.EDIT, {
    kind: 'assignment',
  })
  async close(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.access.assertAssignment(id, actor);
    return this.lifecycle.close(id, actor);
  }

  @Post(':id/reopen')
  @Audit(AUDIT_EVENT.EVALUATION_ASSIGNMENT_REOPENED)
  @RequireMenuPermission(MENU_PATH.EVALUATION_ASSIGNMENT, MENU_ACTION.EDIT, {
    kind: 'assignment',
  })
  async reopen(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.access.assertAssignment(id, actor);
    return this.lifecycle.reopen(id, actor);
  }

  @Post(':id/release')
  @Audit(AUDIT_EVENT.EVALUATION_RESULTS_RELEASED)
  @RequireMenuPermission(MENU_PATH.EVALUATION_ASSIGNMENT, MENU_ACTION.EDIT, {
    kind: 'assignment',
  })
  async release(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.access.assertAssignment(id, actor);
    return this.lifecycle.release(id, actor);
  }

  @Post(':id/unrelease')
  @Audit(AUDIT_EVENT.EVALUATION_RESULTS_UNRELEASED)
  @RequireMenuPermission(MENU_PATH.EVALUATION_ASSIGNMENT, MENU_ACTION.EDIT, {
    kind: 'assignment',
  })
  async unrelease(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.access.assertAssignment(id, actor);
    return this.lifecycle.unrelease(id, actor);
  }

  @Post(':id/remind')
  @Audit(AUDIT_EVENT.EVALUATION_REMINDER_SENT)
  @RequireMenuPermission(MENU_PATH.EVALUATION_ASSIGNMENT, MENU_ACTION.EDIT, {
    kind: 'assignment',
  })
  async remind(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RemindEvaluatorsDto,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.access.assertAssignment(id, actor);
    return this.lifecycle.remind(id, dto);
  }

  @Put(':id/evaluators/:evaluatorId/extension')
  @Audit(AUDIT_EVENT.EVALUATION_EVALUATOR_EXTENDED)
  @RequireMenuPermission(MENU_PATH.EVALUATION_ASSIGNMENT, MENU_ACTION.EDIT, {
    kind: 'assignment',
  })
  async extend(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('evaluatorId', ParseUUIDPipe) evaluatorId: string,
    @Body() dto: ExtendEvaluatorDto,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.access.assertAssignment(id, actor);
    return this.lifecycle.extend(id, evaluatorId, dto);
  }

  @Post(':id/tasks/:taskId/allow-resubmit')
  @Audit(AUDIT_EVENT.EVALUATION_TASK_REOPENED)
  @RequireMenuPermission(MENU_PATH.EVALUATION_ASSIGNMENT, MENU_ACTION.EDIT, {
    kind: 'assignment',
  })
  async allowResubmit(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.access.assertAssignment(id, actor);
    return this.lifecycle.allowResubmit(id, taskId, actor);
  }

  @Get(':id/appeals')
  @RequireMenuPermission(...VIEW)
  async appeals(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.access.assertAssignment(id, actor);
    return this.lifecycle.listAppeals(id);
  }

  @Put('appeals/:appealId')
  @Audit(AUDIT_EVENT.SCORE_APPEAL_RESPONDED)
  @RequireMenuPermission(MENU_PATH.EVALUATION_ASSIGNMENT, MENU_ACTION.EDIT)
  async respond(
    @Param('appealId', ParseUUIDPipe) appealId: string,
    @Body() dto: RespondScoreAppealDto,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.access.assertAssignment(
      await this.lifecycle.assignmentIdOfAppeal(appealId),
      actor,
    );
    return this.lifecycle.respondAppeal(appealId, dto, actor);
  }
}

/** ฝั่งผู้ถูกประเมิน — ยื่น/ดูคำร้องขอทบทวนคะแนนของตัวเอง */
@ApiTags('score-appeal')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, MenuPermissionGuard)
@Controller('score-appeals')
export class ScoreAppealController {
  constructor(private readonly lifecycle: AssignmentLifecycleService) {}

  @Get('my')
  @RequireMenuPermission(MENU_PATH.MY_SCORES, MENU_ACTION.VIEW)
  mine(@CurrentUser() actor: AuthUser) {
    return this.lifecycle.myAppeals(actor);
  }

  @Post()
  @Audit(AUDIT_EVENT.SCORE_APPEAL_CREATED)
  @RequireMenuPermission(MENU_PATH.MY_SCORES, MENU_ACTION.VIEW)
  create(@Body() dto: CreateScoreAppealDto, @CurrentUser() actor: AuthUser) {
    return this.lifecycle.createAppeal(dto, actor);
  }
}
