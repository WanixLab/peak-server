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
@UseGuards(JwtAuthGuard)
@Controller('scoring-rubric')
export class ScoringRubricController {
  constructor(private readonly service: ScoringRubricService) {}

  @Get('metadata')
  @ApiFormResponseExample(RUBRIC_RESPONSE_EXAMPLES.metadata)
  metadata() {
    return this.service.metadata();
  }

  @Get('versions/:versionId/rubrics')
  @ApiFormResponseExample(RUBRIC_RESPONSE_EXAMPLES.list)
  list(
    @Param('versionId', ParseUUIDPipe) versionId: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.list(versionId, actor);
  }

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

  @Get('rubrics/:id')
  @ApiFormResponseExample(RUBRIC_RESPONSE_EXAMPLES.rubric)
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.findOne(id, actor);
  }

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

  @Delete('rubrics/:id')
  @Audit(AUDIT_EVENT.RUBRIC_DELETED)
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.deleted)
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.remove(id, actor);
  }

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

  @Post('rubrics/:rubricId/criteria/generate-from-fields')
  @Audit(AUDIT_EVENT.RUBRIC_CRITERIA_GENERATED, { entityParam: 'rubricId' })
  @ApiFormResponseExample(RUBRIC_RESPONSE_EXAMPLES.rubric, 201)
  generateCriteriaFromFields(
    @Param('rubricId', ParseUUIDPipe) rubricId: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.generateCriteriaFromFields(rubricId, actor);
  }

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

  @Put('criteria/:id/field-scoring')
  @Audit(AUDIT_EVENT.RUBRIC_CRITERION_SCORING_UPDATED)
  updateCriterionFieldScoring(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCriterionFieldScoringDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.updateCriterionFieldScoring(id, dto, actor);
  }

  @Delete('criteria/:id')
  @Audit(AUDIT_EVENT.RUBRIC_CRITERION_DELETED)
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.deleted)
  removeCriterion(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.removeCriterion(id, actor);
  }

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
