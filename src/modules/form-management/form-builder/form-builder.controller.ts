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
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../authentication/auth/decorators/current-user.decorator';
import type { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import { MENU_ACTION, FORM_MENU_PATHS } from '../../../constants';
import { RequireMenuPermission } from '../../authentication/auth/decorators/require-menu-permission.decorator';
import { MenuPermissionGuard } from '../../authentication/auth/guards/menu-permission.guard';
import { JwtAuthGuard } from '../../authentication/auth/guards/jwt-auth.guard';
import {
  ApiFormResponseExample,
  FORM_RESPONSE_EXAMPLES,
} from '../docs/response-examples';
import {
  CloneFormAsTemplateDto,
  CreateCategoryDto,
  CreateConditionDto,
  CreateFieldDto,
  CreateFormDto,
  CreateOptionDto,
  CreateSectionDto,
  CreateTagDto,
  CreateValidationDto,
  CreateVersionDto,
  ListFormsDto,
  PublishVersionDto,
  ReplaceVersionSchemaDto,
  ReplaceFormTagsDto,
  UpdateCategoryDto,
  UpdateConditionDto,
  UpdateFieldDto,
  UpdateFormDto,
  UpdateOptionDto,
  UpdateSectionDto,
  UpdateTagDto,
  UpdateValidationDto,
  UpdateVersionDto,
  UpsertScoringDto,
} from './dto/form-builder.dto';
import { FormBuilderService } from './form-builder.service';
import { Audit } from '../../activity-logs/audit-log/decorators/audit.decorator';
import { AUDIT_EVENT } from '../../../constants';

@ApiTags('form-builder')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, MenuPermissionGuard)
@Controller('form-builder')
export class FormBuilderController {
  constructor(private readonly service: FormBuilderService) {}

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.VIEW)
  @Get('metadata')
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.metadata)
  @ApiOperation({ summary: 'ค่าที่ API รองรับสำหรับ field และ configuration' })
  metadata() {
    return this.service.getMetadata();
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.VIEW)
  @Get('categories')
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.categories)
  listCategories() {
    return this.service.listCategories();
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.CREATE)
  @Post('categories')
  @Audit(AUDIT_EVENT.FORM_CATEGORY_CREATED)
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.category, 201)
  createCategory(
    @Body() dto: CreateCategoryDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.createCategory(dto, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, {
    kind: 'category',
  })
  @Put('categories/:id')
  @Audit(AUDIT_EVENT.FORM_CATEGORY_UPDATED)
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.category)
  updateCategory(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCategoryDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.updateCategory(id, dto, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.DELETE, {
    kind: 'category',
  })
  @Delete('categories/:id')
  @Audit(AUDIT_EVENT.FORM_CATEGORY_DELETED)
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.deleted)
  removeCategory(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.removeCategory(id, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.VIEW)
  @Get('tags')
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.tags)
  listTags() {
    return this.service.listTags();
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.CREATE)
  @Post('tags')
  @Audit(AUDIT_EVENT.FORM_TAG_CREATED)
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.tag, 201)
  createTag(@Body() dto: CreateTagDto, @CurrentUser() actor: AuthUser) {
    return this.service.createTag(dto, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, { kind: 'tag' })
  @Put('tags/:id')
  @Audit(AUDIT_EVENT.FORM_TAG_UPDATED)
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.tag)
  updateTag(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTagDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.updateTag(id, dto, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.DELETE, { kind: 'tag' })
  @Delete('tags/:id')
  @Audit(AUDIT_EVENT.FORM_TAG_DELETED)
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.deleted)
  removeTag(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.removeTag(id, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.VIEW)
  @Get('forms')
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.forms)
  findAll(@Query() query: ListFormsDto, @CurrentUser() actor: AuthUser) {
    return this.service.findAll(query, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.VIEW)
  @Get('forms/summary')
  @ApiOperation({ summary: 'สรุปจำนวนฟอร์มสำหรับหน้ารายการ' })
  getFormsSummary(@CurrentUser() actor: AuthUser) {
    return this.service.getFormsSummary(actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.CREATE)
  @Post('forms')
  @Audit(AUDIT_EVENT.FORM_CREATED)
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.form, 201)
  create(@Body() dto: CreateFormDto, @CurrentUser() actor: AuthUser) {
    return this.service.create(dto, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.VIEW)
  @Get('forms/:id')
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.form)
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.findOne(id, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, { kind: 'form' })
  @Put('forms/:id')
  @Audit(AUDIT_EVENT.FORM_UPDATED)
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.form)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateFormDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.update(id, dto, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.DELETE, { kind: 'form' })
  @Delete('forms/:id')
  @Audit(AUDIT_EVENT.FORM_DELETED)
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.deleted)
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.remove(id, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.CREATE)
  @Post('forms/:id/clone-as-template')
  @Audit(AUDIT_EVENT.FORM_CLONED_AS_TEMPLATE)
  @ApiOperation({ summary: 'คัดลอก Form เป็น Template ใหม่โดยไม่แก้ต้นฉบับ' })
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.form, 201)
  cloneAsTemplate(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CloneFormAsTemplateDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.cloneAsTemplate(id, dto, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, { kind: 'form' })
  @Post('forms/:id/archive')
  @Audit(AUDIT_EVENT.FORM_ARCHIVED)
  @ApiOperation({ summary: 'เก็บ form หรือ template ออกจากรายการใช้งาน' })
  archive(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.archive(id, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, { kind: 'form' })
  @Post('forms/:id/restore')
  @Audit(AUDIT_EVENT.FORM_RESTORED)
  @ApiOperation({ summary: 'นำ form หรือ template กลับจากคลังเก็บถาวร' })
  restore(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.restore(id, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, { kind: 'form' })
  @Put('forms/:id/tags')
  @Audit(AUDIT_EVENT.FORM_TAGS_UPDATED)
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.form)
  replaceTags(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReplaceFormTagsDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.replaceTags(id, dto, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.VIEW)
  @Get('forms/:formId/versions')
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.versions)
  listVersions(
    @Param('formId', ParseUUIDPipe) formId: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.listVersions(formId, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, {
    kind: 'form',
    param: 'formId',
  })
  @Post('forms/:formId/versions')
  @Audit(AUDIT_EVENT.FORM_VERSION_CREATED)
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.version, 201)
  @ApiOperation({
    summary: 'สร้าง version เปล่าหรือ clone schema จาก source_version_id',
  })
  createVersion(
    @Param('formId', ParseUUIDPipe) formId: string,
    @Body() dto: CreateVersionDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.createVersion(formId, dto, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.VIEW)
  @Get('versions/:id')
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.version)
  @ApiOperation({
    summary: 'ดึง schema เต็มสำหรับ builder และเตรียมส่งต่อให้ assign',
  })
  getVersion(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.getVersion(id, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.VIEW)
  @Get('versions/:id/readiness')
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.readiness)
  @ApiOperation({
    summary: 'ตรวจว่า schema พร้อม publish และส่งต่อให้ assign หรือยัง',
  })
  checkVersionReadiness(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.checkVersionReadiness(id, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, { kind: 'version' })
  @Put('versions/:id')
  @Audit(AUDIT_EVENT.FORM_VERSION_UPDATED)
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.version)
  updateVersion(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateVersionDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.updateVersion(id, dto, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, { kind: 'version' })
  @Put('versions/:id/schema')
  @Audit(AUDIT_EVENT.FORM_VERSION_SCHEMA_SAVED)
  @ApiOperation({
    summary: 'แทนที่ schema ทั้งชุดของ version ที่ยังไม่เผยแพร่',
  })
  replaceVersionSchema(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReplaceVersionSchemaDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.replaceVersionSchema(id, dto, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, { kind: 'version' })
  @Post('versions/:id/publish')
  @Audit(AUDIT_EVENT.FORM_VERSION_PUBLISHED)
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.version, 201)
  @ApiOperation({ summary: 'publish และล็อก schema ของ version' })
  publishVersion(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PublishVersionDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.publishVersion(id, dto, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, { kind: 'version' })
  @Post('versions/:id/deactivate')
  @Audit(AUDIT_EVENT.FORM_VERSION_DEACTIVATED)
  @ApiOperation({ summary: 'หยุดใช้ version ที่เผยแพร่สำหรับงานใหม่' })
  deactivateVersion(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.deactivateVersion(id, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, { kind: 'version' })
  @Post('versions/:id/reactivate')
  @Audit(AUDIT_EVENT.FORM_VERSION_REACTIVATED)
  @ApiOperation({ summary: 'นำ version ที่เคยเผยแพร่กลับมาใช้สำหรับงานใหม่' })
  reactivateVersion(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.reactivateVersion(id, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, { kind: 'version' })
  @Delete('versions/:id')
  @Audit(AUDIT_EVENT.FORM_VERSION_DELETED)
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.deleted)
  removeVersion(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.removeVersion(id, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, {
    kind: 'version',
    param: 'versionId',
  })
  @Post('versions/:versionId/sections')
  @Audit(AUDIT_EVENT.FORM_SECTION_CREATED)
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.section, 201)
  createSection(
    @Param('versionId', ParseUUIDPipe) versionId: string,
    @Body() dto: CreateSectionDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.createSection(versionId, dto, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, { kind: 'section' })
  @Put('sections/:id')
  @Audit(AUDIT_EVENT.FORM_SECTION_UPDATED)
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.section)
  updateSection(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSectionDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.updateSection(id, dto, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, { kind: 'section' })
  @Delete('sections/:id')
  @Audit(AUDIT_EVENT.FORM_SECTION_DELETED)
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.deleted)
  removeSection(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.removeSection(id, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, {
    kind: 'section',
    param: 'sectionId',
  })
  @Post('sections/:sectionId/fields')
  @Audit(AUDIT_EVENT.FORM_FIELD_CREATED)
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.field, 201)
  createField(
    @Param('sectionId', ParseUUIDPipe) sectionId: string,
    @Body() dto: CreateFieldDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.createField(sectionId, dto, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, { kind: 'field' })
  @Put('fields/:id')
  @Audit(AUDIT_EVENT.FORM_FIELD_UPDATED)
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.field)
  updateField(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateFieldDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.updateField(id, dto, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, { kind: 'field' })
  @Delete('fields/:id')
  @Audit(AUDIT_EVENT.FORM_FIELD_DELETED)
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.deleted)
  removeField(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.removeField(id, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, {
    kind: 'field',
    param: 'fieldId',
  })
  @Post('fields/:fieldId/validations')
  @Audit(AUDIT_EVENT.FORM_VALIDATION_CREATED)
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.validation, 201)
  createValidation(
    @Param('fieldId', ParseUUIDPipe) fieldId: string,
    @Body() dto: CreateValidationDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.createValidation(fieldId, dto, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, {
    kind: 'validation',
  })
  @Put('validations/:id')
  @Audit(AUDIT_EVENT.FORM_VALIDATION_UPDATED)
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.validation)
  updateValidation(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateValidationDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.updateValidation(id, dto, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, {
    kind: 'validation',
  })
  @Delete('validations/:id')
  @Audit(AUDIT_EVENT.FORM_VALIDATION_DELETED)
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.deleted)
  removeValidation(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.removeValidation(id, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, {
    kind: 'field',
    param: 'fieldId',
  })
  @Put('fields/:fieldId/scoring')
  @Audit(AUDIT_EVENT.FORM_FIELD_SCORING_SAVED, { entityParam: 'fieldId' })
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.scoring)
  upsertScoring(
    @Param('fieldId', ParseUUIDPipe) fieldId: string,
    @Body() dto: UpsertScoringDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.upsertScoring(fieldId, dto, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, {
    kind: 'field',
    param: 'fieldId',
  })
  @Delete('fields/:fieldId/scoring')
  @Audit(AUDIT_EVENT.FORM_FIELD_SCORING_DELETED, { entityParam: 'fieldId' })
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.deleted)
  removeScoring(
    @Param('fieldId', ParseUUIDPipe) fieldId: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.removeScoring(fieldId, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, {
    kind: 'field',
    param: 'fieldId',
  })
  @Post('fields/:fieldId/options')
  @Audit(AUDIT_EVENT.FORM_OPTION_CREATED)
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.option, 201)
  createOption(
    @Param('fieldId', ParseUUIDPipe) fieldId: string,
    @Body() dto: CreateOptionDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.createOption(fieldId, dto, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, { kind: 'option' })
  @Put('options/:id')
  @Audit(AUDIT_EVENT.FORM_OPTION_UPDATED)
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.option)
  updateOption(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateOptionDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.updateOption(id, dto, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, { kind: 'option' })
  @Delete('options/:id')
  @Audit(AUDIT_EVENT.FORM_OPTION_DELETED)
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.deleted)
  removeOption(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.removeOption(id, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, {
    kind: 'field',
    param: 'sourceFieldId',
  })
  @Post('fields/:sourceFieldId/conditions')
  @Audit(AUDIT_EVENT.FORM_CONDITION_CREATED)
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.condition, 201)
  createCondition(
    @Param('sourceFieldId', ParseUUIDPipe) sourceFieldId: string,
    @Body() dto: CreateConditionDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.createCondition(sourceFieldId, dto, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, {
    kind: 'condition',
  })
  @Put('conditions/:id')
  @Audit(AUDIT_EVENT.FORM_CONDITION_UPDATED)
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.condition)
  updateCondition(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateConditionDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.updateCondition(id, dto, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.EDIT, {
    kind: 'condition',
  })
  @Delete('conditions/:id')
  @Audit(AUDIT_EVENT.FORM_CONDITION_DELETED)
  @ApiFormResponseExample(FORM_RESPONSE_EXAMPLES.deleted)
  removeCondition(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.removeCondition(id, actor);
  }
}
