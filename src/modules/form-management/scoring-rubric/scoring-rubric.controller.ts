import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../authentication/auth/decorators/current-user.decorator';
import type { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import { MENU_ACTION, FORM_MENU_PATHS } from '../../../constants';
import { RequireMenuPermission } from '../../authentication/auth/decorators/require-menu-permission.decorator';
import { MenuPermissionGuard } from '../../authentication/auth/guards/menu-permission.guard';
import { JwtAuthGuard } from '../../authentication/auth/guards/jwt-auth.guard';
import {
  ApiFormResponseExample,
  FORM_RESPONSE_EXAMPLES,
  RUBRIC_RESPONSE_EXAMPLES,
} from '../docs/response-examples';
import {
  ApplyRubricLevelTemplateDto,
  CreateCriterionDto,
  CreateLevelDto,
  CreateRubricDto,
  UpdateCriterionDto,
  UpdateCriterionFieldScoringDto,
  UpdateLevelDto,
  UpdateRubricDto,
} from './dto/scoring-rubric.dto';
import { ScoringRubricService } from './scoring-rubric.service';
import { Audit } from '../../activity-logs/audit-log/decorators/audit.decorator';
import { AUDIT_EVENT } from '../../../constants';

@ApiTags('scoring-rubric')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, MenuPermissionGuard)
@Controller('scoring-rubric')
export class ScoringRubricController {
  constructor(private readonly service: ScoringRubricService) {}

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.VIEW)
  @Get('metadata')
  @ApiFormResponseExample(RUBRIC_RESPONSE_EXAMPLES.metadata)
  metadata() {
    return this.service.metadata();
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.VIEW)
  @Get('versions/:versionId/rubrics')
  @ApiFormResponseExample(RUBRIC_RESPONSE_EXAMPLES.list)
  list(
    @Param('versionId', ParseUUIDPipe) versionId: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.list(versionId, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, {
    kind: 'version',
    param: 'versionId',
  })
  @Post('versions/:versionId/rubrics')
  @Audit(AUDIT_EVENT.RUBRIC_CREATED)
  @ApiFormResponseExample(RUBRIC_RESPONSE_EXAMPLES.rubric, 201)
  create(
    @Param('versionId', ParseUUIDPipe) versionId: string,
    @Body() dto: CreateRubricDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.create(versionId, dto, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.VIEW)
  @Get('rubrics/:id')
  @ApiFormResponseExample(RUBRIC_RESPONSE_EXAMPLES.rubric)
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.findOne(id, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, { kind: 'rubric' })
  @Put('rubrics/:id')
  @Audit(AUDIT_EVENT.RUBRIC_UPDATED)
  @ApiFormResponseExample(RUBRIC_RESPONSE_EXAMPLES.rubric)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRubricDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.update(id, dto, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, { kind: 'rubric' })
  @Delete('rubrics/:id')
  @Audit(AUDIT_EVENT.RUBRIC_DELETED)
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.deleted)
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.remove(id, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, {
    kind: 'rubric',
    param: 'rubricId',
  })
  @Post('rubrics/:rubricId/criteria')
  @Audit(AUDIT_EVENT.RUBRIC_CRITERION_CREATED)
  @ApiFormResponseExample(RUBRIC_RESPONSE_EXAMPLES.criterion, 201)
  createCriterion(
    @Param('rubricId', ParseUUIDPipe) rubricId: string,
    @Body() dto: CreateCriterionDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.createCriterion(rubricId, dto, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, {
    kind: 'rubric',
    param: 'rubricId',
  })
  @Post('rubrics/:rubricId/criteria/generate-from-fields')
  @Audit(AUDIT_EVENT.RUBRIC_CRITERIA_GENERATED, { entityParam: 'rubricId' })
  @ApiFormResponseExample(RUBRIC_RESPONSE_EXAMPLES.rubric, 201)
  generateCriteriaFromFields(
    @Param('rubricId', ParseUUIDPipe) rubricId: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.generateCriteriaFromFields(rubricId, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, {
    kind: 'criterion',
  })
  @Put('criteria/:id')
  @Audit(AUDIT_EVENT.RUBRIC_CRITERION_UPDATED)
  @ApiFormResponseExample(RUBRIC_RESPONSE_EXAMPLES.criterion)
  updateCriterion(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCriterionDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.updateCriterion(id, dto, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, {
    kind: 'criterion',
  })
  @Put('criteria/:id/field-scoring')
  @Audit(AUDIT_EVENT.RUBRIC_CRITERION_SCORING_UPDATED)
  updateCriterionFieldScoring(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCriterionFieldScoringDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.updateCriterionFieldScoring(id, dto, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, {
    kind: 'criterion',
  })
  @Delete('criteria/:id')
  @Audit(AUDIT_EVENT.RUBRIC_CRITERION_DELETED)
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.deleted)
  removeCriterion(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.removeCriterion(id, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, {
    kind: 'criterion',
    param: 'criterionId',
  })
  @Post('criteria/:criterionId/levels')
  @Audit(AUDIT_EVENT.RUBRIC_LEVEL_CREATED)
  @ApiFormResponseExample(RUBRIC_RESPONSE_EXAMPLES.level, 201)
  createLevel(
    @Param('criterionId', ParseUUIDPipe) criterionId: string,
    @Body() dto: CreateLevelDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.createLevel(criterionId, dto, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, {
    kind: 'criterion',
    param: 'criterionId',
  })
  @Post('criteria/:criterionId/levels/apply-template')
  @Audit(AUDIT_EVENT.RUBRIC_LEVEL_TEMPLATE_APPLIED, {
    entityParam: 'criterionId',
  })
  @ApiFormResponseExample(RUBRIC_RESPONSE_EXAMPLES.rubric, 201)
  applyLevelTemplate(
    @Param('criterionId', ParseUUIDPipe) criterionId: string,
    @Body() dto: ApplyRubricLevelTemplateDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.applyLevelTemplate(criterionId, dto, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, { kind: 'level' })
  @Put('levels/:id')
  @Audit(AUDIT_EVENT.RUBRIC_LEVEL_UPDATED)
  @ApiFormResponseExample(RUBRIC_RESPONSE_EXAMPLES.level)
  updateLevel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateLevelDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.updateLevel(id, dto, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, { kind: 'level' })
  @Delete('levels/:id')
  @Audit(AUDIT_EVENT.RUBRIC_LEVEL_DELETED)
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.deleted)
  removeLevel(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.removeLevel(id, actor);
  }
}
