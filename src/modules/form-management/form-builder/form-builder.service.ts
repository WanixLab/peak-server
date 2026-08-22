import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  RequestTimeoutException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { nowLocal } from '../../../common/time.util';
import { PrismaService } from '../../../database/prisma.service';
import { ServiceResponse } from '../../../response';
import type { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import {
  CONDITION_ACTIONS,
  CONDITION_OPERATORS,
  CreateCategoryDto,
  CreateConditionDto,
  CreateFieldDto,
  CreateFormDto,
  CreateOptionDto,
  CreateSectionDto,
  CreateTagDto,
  CreateValidationDto,
  CreateVersionDto,
  FORM_FIELD_TYPES,
  ListFormsDto,
  PublishVersionDto,
  ReplaceVersionSchemaDto,
  ReplaceFormTagsDto,
  SCORING_TYPES,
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
  VALIDATION_TYPES,
} from './dto/form-builder.dto';

const auditSelect = {
  id: true,
  is_active: true,
  created_by: true,
  created_at: true,
  updated_by: true,
  updated_at: true,
} as const;

const formSelect = {
  ...auditSelect,
  status_id: true,
  department_id: true,
  form_category_id: true,
  code: true,
  name: true,
  description: true,
  is_template: true,
  is_private: true,
  statuses: { select: { id: true, code: true, name: true } },
  departments: { select: { id: true, code: true, name: true } },
  form_categories: { select: { id: true, name: true } },
  form_tag_maps: {
    where: { is_active: true },
    select: {
      form_tags: {
        select: { id: true, name: true, description: true, is_active: true },
      },
    },
  },
  form_versions: {
    where: { is_active: true },
    orderBy: { version_no: 'desc' as const },
    select: {
      id: true,
      status_id: true,
      version_no: true,
      name: true,
      description: true,
      published_at: true,
      created_at: true,
      statuses: { select: { id: true, code: true, name: true } },
    },
  },
} satisfies Prisma.formsSelect;

const fullVersionInclude = {
  forms: {
    select: {
      id: true,
      code: true,
      name: true,
      is_template: true,
      is_private: true,
    },
  },
  statuses: { select: { id: true, code: true, name: true } },
  form_sections: {
    where: { is_active: true },
    orderBy: [{ sort_order: 'asc' as const }, { created_at: 'asc' as const }],
    include: {
      form_fields: {
        where: { is_active: true },
        orderBy: [
          { sort_order: 'asc' as const },
          { created_at: 'asc' as const },
        ],
        include: {
          form_field_validations: {
            where: { is_active: true },
            orderBy: { created_at: 'asc' as const },
          },
          form_field_scoring: true,
          form_field_options: {
            where: { is_active: true },
            orderBy: [
              { sort_order: 'asc' as const },
              { created_at: 'asc' as const },
            ],
          },
          form_field_conditions_form_field_conditions_source_field_idToform_fields:
            {
              where: { is_active: true },
              orderBy: [
                { sort_order: 'asc' as const },
                { created_at: 'asc' as const },
              ],
            },
        },
      },
    },
  },
  rubrics: {
    where: { is_active: true },
    orderBy: { created_at: 'asc' as const },
    include: {
      statuses: { select: { id: true, code: true, name: true } },
      rubric_criteria: {
        where: { is_active: true },
        orderBy: [
          { sort_order: 'asc' as const },
          { created_at: 'asc' as const },
        ],
        include: {
          rubric_levels: {
            where: { is_active: true },
            orderBy: [
              { sort_order: 'asc' as const },
              { level_no: 'asc' as const },
            ],
          },
        },
      },
    },
  },
} satisfies Prisma.form_versionsInclude;

type Tx = Prisma.TransactionClient;
type FormRow = Prisma.formsGetPayload<{ select: typeof formSelect }>;
type FullVersionRow = Prisma.form_versionsGetPayload<{
  include: typeof fullVersionInclude;
}>;

@Injectable()
export class FormBuilderService {
  constructor(private readonly prisma: PrismaService) {}

  getMetadata(): ServiceResponse<Record<string, readonly string[]>> {
    return ServiceResponse.ok({
      field_types: FORM_FIELD_TYPES,
      validation_types: VALIDATION_TYPES,
      scoring_types: SCORING_TYPES,
      condition_operators: CONDITION_OPERATORS,
      condition_actions: CONDITION_ACTIONS,
    });
  }

  async listCategories() {
    const rows = await this.prisma.form_categories.findMany({
      where: { is_active: true },
      orderBy: { name: 'asc' },
    });
    return ServiceResponse.ok(rows, 'Form categories retrieved successfully');
  }

  async createCategory(dto: CreateCategoryDto, actor: AuthUser) {
    const row = await this.write(() =>
      this.prisma.form_categories.create({
        data: { ...dto, created_by: actor.username, created_at: nowLocal() },
      }),
    );
    return ServiceResponse.created(row, 'Form category created successfully');
  }

  async updateCategory(id: string, dto: UpdateCategoryDto, actor: AuthUser) {
    await this.requireActive('form_categories', id, 'Form category');
    const row = await this.write(() =>
      this.prisma.form_categories.update({
        where: { id },
        data: { ...dto, updated_by: actor.username, updated_at: nowLocal() },
      }),
    );
    return ServiceResponse.ok(row, 'Form category updated successfully');
  }

  async removeCategory(id: string, actor: AuthUser) {
    await this.requireActive('form_categories', id, 'Form category');
    if (
      await this.prisma.forms.count({
        where: { form_category_id: id, is_active: true },
      })
    ) {
      throw new BadRequestException('Form category is used by active forms');
    }
    await this.softDelete('form_categories', id, actor.username);
    return ServiceResponse.empty('Form category deleted successfully');
  }

  async listTags() {
    const rows = await this.prisma.form_tags.findMany({
      where: { is_active: true },
      orderBy: { name: 'asc' },
    });
    return ServiceResponse.ok(rows, 'Form tags retrieved successfully');
  }

  async createTag(dto: CreateTagDto, actor: AuthUser) {
    const row = await this.write(() =>
      this.prisma.form_tags.create({
        data: { ...dto, created_by: actor.username, created_at: nowLocal() },
      }),
    );
    return ServiceResponse.created(row, 'Form tag created successfully');
  }

  async updateTag(id: string, dto: UpdateTagDto, actor: AuthUser) {
    await this.requireActive('form_tags', id, 'Form tag');
    const row = await this.write(() =>
      this.prisma.form_tags.update({
        where: { id },
        data: { ...dto, updated_by: actor.username, updated_at: nowLocal() },
      }),
    );
    return ServiceResponse.ok(row, 'Form tag updated successfully');
  }

  async removeTag(id: string, actor: AuthUser) {
    await this.requireActive('form_tags', id, 'Form tag');
    const audit = {
      is_active: false,
      updated_by: actor.username,
      updated_at: nowLocal(),
    };
    await this.prisma.$transaction([
      this.prisma.form_tag_maps.updateMany({
        where: { tag_id: id, is_active: true },
        data: audit,
      }),
      this.prisma.form_tags.update({ where: { id }, data: audit }),
    ]);
    return ServiceResponse.empty('Form tag deleted successfully');
  }

  async findAll(query: ListFormsDto) {
    const where: Prisma.formsWhereInput = {
      is_active: true,
      status_id: query.status_id,
      department_id: query.department_id,
      form_category_id: query.form_category_id,
      is_template: query.is_template,
      is_private: query.is_private,
      form_tag_maps: query.tag_id
        ? { some: { tag_id: query.tag_id, is_active: true } }
        : undefined,
    };
    if (query.keyword) {
      where.OR = [
        { code: { contains: query.keyword, mode: 'insensitive' } },
        { name: { contains: query.keyword, mode: 'insensitive' } },
        { description: { contains: query.keyword, mode: 'insensitive' } },
      ];
    }
    const allowed = ['code', 'name', 'created_at', 'updated_at'];
    const sort = allowed.includes(query.sort_field ?? '')
      ? query.sort_field!
      : 'created_at';
    const [rows, total_count] = await Promise.all([
      this.prisma.forms.findMany({
        where,
        select: formSelect,
        orderBy: { [sort]: query.sort_dir ?? 'desc' },
        skip: query.page * query.page_size,
        take: query.page_size,
      }),
      this.prisma.forms.count({ where }),
    ]);
    return ServiceResponse.ok(
      { items: rows.map((row) => this.mapForm(row)), total_count },
      'Forms retrieved successfully',
    );
  }

  async getFormsSummary() {
    const activeWhere: Prisma.formsWhereInput = { is_active: true };
    const publishedWhere: Prisma.formsWhereInput = {
      ...activeWhere,
      form_versions: {
        some: { is_active: true, published_at: { not: null } },
      },
    };
    const [total, published, templates] = await Promise.all([
      this.prisma.forms.count({ where: activeWhere }),
      this.prisma.forms.count({ where: publishedWhere }),
      this.prisma.forms.count({
        where: { ...activeWhere, is_template: true },
      }),
    ]);
    return ServiceResponse.ok(
      { total, published, draft: total - published, templates },
      'Form summary retrieved successfully',
    );
  }

  async findOne(id: string) {
    return ServiceResponse.ok(
      this.mapForm(await this.getForm(id)),
      'Form retrieved successfully',
    );
  }

  async create(dto: CreateFormDto, actor: AuthUser) {
    await this.validateFormReferences(dto);
    if (dto.tag_ids?.length) await this.requireTags(dto.tag_ids);
    if (dto.initial_version_name && !dto.initial_version_status_id) {
      throw new BadRequestException(
        'initial_version_status_id is required with initial_version_name',
      );
    }
    const id = await this.write(() =>
      this.prisma.$transaction(async (tx) => {
        const form = await tx.forms.create({
          data: {
            status_id: dto.status_id,
            department_id: dto.department_id ?? null,
            form_category_id: dto.form_category_id ?? null,
            code: dto.code,
            name: dto.name,
            description: dto.description ?? null,
            is_template: dto.is_template ?? false,
            is_private: dto.is_private ?? true,
            created_by: actor.username,
            created_at: nowLocal(),
          },
          select: { id: true },
        });
        if (dto.tag_ids?.length) {
          await tx.form_tag_maps.createMany({
            data: dto.tag_ids.map((tag_id) => ({
              form_id: form.id,
              tag_id,
              created_by: actor.username,
              created_at: nowLocal(),
            })),
          });
        }
        if (dto.initial_version_name && dto.initial_version_status_id) {
          await tx.form_versions.create({
            data: {
              form_id: form.id,
              status_id: dto.initial_version_status_id,
              version_no: 1,
              name: dto.initial_version_name,
              created_by: actor.username,
              created_at: nowLocal(),
            },
          });
        }
        return form.id;
      }),
    );
    return ServiceResponse.created(
      this.mapForm(await this.getForm(id)),
      'Form created successfully',
    );
  }

  async update(id: string, dto: UpdateFormDto, actor: AuthUser) {
    await this.requireActive('forms', id, 'Form');
    await this.validateFormReferences(dto);
    if (dto.tag_ids) await this.requireTags(dto.tag_ids);
    const {
      tag_ids,
      initial_version_name: _initialName,
      initial_version_status_id: _initialStatus,
      ...data
    } = dto;
    void _initialName;
    void _initialStatus;
    await this.write(() =>
      this.prisma.$transaction(async (tx) => {
        await tx.forms.update({
          where: { id },
          data: { ...data, updated_by: actor.username, updated_at: nowLocal() },
        });
        if (tag_ids) await this.replaceTagsTx(tx, id, tag_ids, actor.username);
      }),
    );
    return ServiceResponse.ok(
      this.mapForm(await this.getForm(id)),
      'Form updated successfully',
    );
  }

  async replaceTags(id: string, dto: ReplaceFormTagsDto, actor: AuthUser) {
    await this.requireActive('forms', id, 'Form');
    await this.requireTags(dto.tag_ids);
    await this.write(() =>
      this.prisma.$transaction((tx) =>
        this.replaceTagsTx(tx, id, dto.tag_ids, actor.username),
      ),
    );
    return this.findOne(id);
  }

  async remove(id: string, actor: AuthUser) {
    await this.requireActive('forms', id, 'Form');
    const used = await this.prisma.evaluation_assignments.count({
      where: { form_versions: { form_id: id }, is_active: true },
    });
    if (used)
      throw new BadRequestException('Cannot delete a form used by assignments');
    await this.softDelete('forms', id, actor.username);
    return ServiceResponse.empty('Form deleted successfully');
  }

  async listVersions(formId: string) {
    await this.requireActive('forms', formId, 'Form');
    const rows = await this.prisma.form_versions.findMany({
      where: { form_id: formId, is_active: true },
      include: { statuses: { select: { id: true, code: true, name: true } } },
      orderBy: { version_no: 'desc' },
    });
    return ServiceResponse.ok(rows, 'Form versions retrieved successfully');
  }

  async getVersion(id: string) {
    return ServiceResponse.ok(
      await this.getVersionRow(id),
      'Form version schema retrieved successfully',
    );
  }

  async checkVersionReadiness(id: string) {
    const version = await this.getVersionRow(id);
    const issues = this.collectReadinessIssues(version);
    return ServiceResponse.ok(
      {
        form_version_id: id,
        is_ready: issues.length === 0,
        published_at: version.published_at,
        issues,
      },
      issues.length
        ? 'Form version is not ready for publish or assignment'
        : 'Form version is ready for publish and assignment',
    );
  }

  async createVersion(formId: string, dto: CreateVersionDto, actor: AuthUser) {
    await this.requireActive('forms', formId, 'Form');
    await this.requireStatus(dto.status_id);
    if (dto.source_version_id) await this.requireVersion(dto.source_version_id);
    const id = await this.write(() =>
      this.prisma.$transaction(async (tx) => {
        const aggregate = await tx.form_versions.aggregate({
          where: { form_id: formId },
          _max: { version_no: true },
        });
        const version = await tx.form_versions.create({
          data: {
            form_id: formId,
            status_id: dto.status_id,
            version_no: dto.version_no ?? (aggregate._max.version_no ?? 0) + 1,
            name: dto.name,
            description: dto.description ?? null,
            created_by: actor.username,
            created_at: nowLocal(),
          },
          select: { id: true },
        });
        if (dto.source_version_id) {
          await this.cloneVersionSchema(
            tx,
            dto.source_version_id,
            version.id,
            actor.username,
          );
        }
        return version.id;
      }),
    );
    const response = await this.getVersion(id);
    return ServiceResponse.created(
      response.data,
      'Form version created successfully',
    );
  }

  async updateVersion(id: string, dto: UpdateVersionDto, actor: AuthUser) {
    await this.ensureVersionMutable(id);
    if (dto.status_id) await this.requireStatus(dto.status_id);
    const { source_version_id: _source, ...data } = dto;
    void _source;
    await this.write(() =>
      this.prisma.form_versions.update({
        where: { id },
        data: { ...data, updated_by: actor.username, updated_at: nowLocal() },
      }),
    );
    return this.getVersion(id);
  }

  async replaceVersionSchema(
    id: string,
    dto: ReplaceVersionSchemaDto,
    actor: AuthUser,
  ) {
    await this.ensureVersionMutable(id);
    const fieldCodes = new Set<string>();
    const scoredFields = dto.sections.flatMap((section) =>
      section.fields.filter((field) => field.scoring),
    );
    const totalWeight = scoredFields.reduce(
      (sum, field) => sum + Number(field.scoring?.weight ?? 0),
      0,
    );
    if (scoredFields.length && Math.abs(totalWeight - 100) > 0.001) {
      throw new BadRequestException(
        `Total active field scoring weight must equal 100 (current total: ${Number(totalWeight.toFixed(2))})`,
      );
    }
    for (const section of dto.sections) {
      for (const field of section.fields) {
        if (fieldCodes.has(field.field_code)) {
          throw new BadRequestException(
            `Duplicate field_code: ${field.field_code}`,
          );
        }
        fieldCodes.add(field.field_code);
        if (
          ['radio', 'checkbox', 'dropdown', 'yes_no'].includes(
            field.field_type,
          ) &&
          !field.options?.length
        ) {
          throw new BadRequestException(
            `Field ${field.field_code} requires at least one option`,
          );
        }
        if (
          field.scoring?.scoring_type === 'numeric' &&
          field.field_type !== 'number'
        ) {
          throw new BadRequestException(
            `Numeric scoring can only be used with number field ${field.field_code}`,
          );
        }
        if (
          field.scoring?.scoring_type === 'option' &&
          field.options?.some((option) => option.score == null)
        ) {
          throw new BadRequestException(
            `Every option of scored field ${field.field_code} must have a score`,
          );
        }
        for (const validation of field.validations ?? []) {
          this.validateValidation(validation);
        }
      }
    }

    await this.write(() =>
      this.prisma.$transaction(
        async (tx) => {
          const existingSections = await tx.form_sections.findMany({
            where: { form_version_id: id, is_active: true },
            include: {
              form_fields: {
                where: { is_active: true },
                select: { id: true },
              },
            },
          });
          await this.softDeleteFieldsTx(
            tx,
            existingSections.flatMap((section) =>
              section.form_fields.map((field) => field.id),
            ),
            actor.username,
          );
          await tx.form_sections.updateMany({
            where: { form_version_id: id, is_active: true },
            data: {
              is_active: false,
              updated_by: actor.username,
              updated_at: nowLocal(),
            },
          });
          await tx.form_versions.update({
            where: { id },
            data: {
              name: dto.name,
              description: dto.description ?? null,
              updated_by: actor.username,
              updated_at: nowLocal(),
            },
          });

          for (const [sectionIndex, section] of dto.sections.entries()) {
            const createdSection = await tx.form_sections.create({
              data: {
                form_version_id: id,
                label: section.label,
                description: section.description ?? null,
                sort_order: sectionIndex + 1,
                created_by: actor.username,
                created_at: nowLocal(),
              },
            });
            for (const [fieldIndex, field] of section.fields.entries()) {
              const createdField = await tx.form_fields.create({
                data: {
                  form_section_id: createdSection.id,
                  field_code: field.field_code,
                  field_type: field.field_type,
                  label: field.label,
                  description: field.description ?? null,
                  placeholder: field.placeholder ?? null,
                  default_value: field.default_value ?? null,
                  is_required: field.is_required ?? false,
                  is_read_only: field.is_read_only ?? false,
                  sort_order: fieldIndex + 1,
                  created_by: actor.username,
                  created_at: nowLocal(),
                },
              });
              if (field.options?.length) {
                await tx.form_field_options.createMany({
                  data: field.options.map((option, optionIndex) => ({
                    field_id: createdField.id,
                    option_code: option.option_code,
                    label: option.label,
                    value: option.value ?? option.option_code,
                    score: option.score,
                    sort_order: optionIndex + 1,
                    created_by: actor.username,
                    created_at: nowLocal(),
                  })),
                });
              }
              if (field.validations?.length) {
                await tx.form_field_validations.createMany({
                  data: field.validations.map((validation) => ({
                    field_id: createdField.id,
                    validation_type: validation.validation_type,
                    value_text: validation.value_text ?? null,
                    value_number: validation.value_number,
                    error_message: validation.error_message ?? null,
                    created_by: actor.username,
                    created_at: nowLocal(),
                  })),
                });
              }
              if (field.scoring) {
                await tx.form_field_scoring.create({
                  data: {
                    field_id: createdField.id,
                    scoring_type: field.scoring.scoring_type,
                    min_score: field.scoring.min_score,
                    max_score: field.scoring.max_score,
                    weight: field.scoring.weight,
                    can_use_decimal: field.scoring.can_use_decimal ?? false,
                    created_by: actor.username,
                    created_at: nowLocal(),
                  },
                });
              }
            }
          }
        },
        {
          maxWait: 5_000,
          timeout: 12_000,
        },
      ),
    );
    return this.getVersion(id);
  }

  async publishVersion(id: string, dto: PublishVersionDto, actor: AuthUser) {
    await this.ensureVersionMutable(id);
    await this.requireStatus(dto.status_id);
    const issues = this.collectReadinessIssues(await this.getVersionRow(id));
    if (issues.length) {
      throw new BadRequestException({
        message: 'Form version is not ready to publish',
        issues,
      });
    }
    await this.prisma.form_versions.update({
      where: { id },
      data: {
        status_id: dto.status_id,
        published_at: nowLocal(),
        updated_by: actor.username,
        updated_at: nowLocal(),
      },
    });
    return this.getVersion(id);
  }

  async removeVersion(id: string, actor: AuthUser) {
    await this.ensureVersionMutable(id);
    if (
      await this.prisma.evaluation_assignments.count({
        where: { form_version_id: id, is_active: true },
      })
    ) {
      throw new BadRequestException('Version is used by assignments');
    }
    await this.softDelete('form_versions', id, actor.username);
    return ServiceResponse.empty('Form version deleted successfully');
  }

  async createSection(
    versionId: string,
    dto: CreateSectionDto,
    actor: AuthUser,
  ) {
    await this.ensureVersionMutable(versionId);
    const row = await this.prisma.form_sections.create({
      data: {
        form_version_id: versionId,
        ...dto,
        description: dto.description ?? null,
        sort_order: dto.sort_order ?? 1,
        created_by: actor.username,
        created_at: nowLocal(),
      },
    });
    return ServiceResponse.created(row, 'Form section created successfully');
  }

  async updateSection(id: string, dto: UpdateSectionDto, actor: AuthUser) {
    const section = await this.requireSection(id);
    await this.ensureVersionMutable(section.form_version_id);
    const row = await this.prisma.form_sections.update({
      where: { id },
      data: { ...dto, updated_by: actor.username, updated_at: nowLocal() },
    });
    return ServiceResponse.ok(row, 'Form section updated successfully');
  }

  async removeSection(id: string, actor: AuthUser) {
    const section = await this.requireSection(id);
    await this.ensureVersionMutable(section.form_version_id);
    const fields = await this.prisma.form_fields.findMany({
      where: { form_section_id: id, is_active: true },
      select: { id: true },
    });
    await this.prisma.$transaction(async (tx) => {
      for (const field of fields)
        await this.softDeleteFieldTx(tx, field.id, actor.username);
      await tx.form_sections.update({
        where: { id },
        data: {
          is_active: false,
          updated_by: actor.username,
          updated_at: nowLocal(),
        },
      });
    });
    return ServiceResponse.empty('Form section deleted successfully');
  }

  async createField(sectionId: string, dto: CreateFieldDto, actor: AuthUser) {
    const section = await this.requireSection(sectionId);
    await this.ensureVersionMutable(section.form_version_id);
    const row = await this.write(() =>
      this.prisma.form_fields.create({
        data: {
          form_section_id: sectionId,
          ...dto,
          description: dto.description ?? null,
          placeholder: dto.placeholder ?? null,
          default_value: dto.default_value ?? null,
          is_required: dto.is_required ?? false,
          is_read_only: dto.is_read_only ?? false,
          sort_order: dto.sort_order ?? 1,
          created_by: actor.username,
          created_at: nowLocal(),
        },
      }),
    );
    return ServiceResponse.created(row, 'Form field created successfully');
  }

  async updateField(id: string, dto: UpdateFieldDto, actor: AuthUser) {
    const field = await this.requireField(id);
    await this.ensureVersionMutable(field.form_sections.form_version_id);
    const row = await this.write(() =>
      this.prisma.form_fields.update({
        where: { id },
        data: { ...dto, updated_by: actor.username, updated_at: nowLocal() },
      }),
    );
    return ServiceResponse.ok(row, 'Form field updated successfully');
  }

  async removeField(id: string, actor: AuthUser) {
    const field = await this.requireField(id);
    await this.ensureVersionMutable(field.form_sections.form_version_id);
    await this.prisma.$transaction((tx) =>
      this.softDeleteFieldTx(tx, id, actor.username),
    );
    return ServiceResponse.empty('Form field deleted successfully');
  }

  async createValidation(
    fieldId: string,
    dto: CreateValidationDto,
    actor: AuthUser,
  ) {
    await this.ensureFieldMutable(fieldId);
    this.validateValidation(dto);
    const row = await this.prisma.form_field_validations.create({
      data: {
        field_id: fieldId,
        ...dto,
        value_text: dto.value_text ?? null,
        value_number: dto.value_number,
        error_message: dto.error_message ?? null,
        created_by: actor.username,
        created_at: nowLocal(),
      },
    });
    return ServiceResponse.created(
      row,
      'Field validation created successfully',
    );
  }

  async updateValidation(
    id: string,
    dto: UpdateValidationDto,
    actor: AuthUser,
  ) {
    const validation = await this.requireValidation(id);
    await this.ensureFieldMutable(validation.field_id);
    this.validateValidation({ ...validation, ...dto });
    const row = await this.prisma.form_field_validations.update({
      where: { id },
      data: { ...dto, updated_by: actor.username, updated_at: nowLocal() },
    });
    return ServiceResponse.ok(row, 'Field validation updated successfully');
  }

  async removeValidation(id: string, actor: AuthUser) {
    const validation = await this.requireValidation(id);
    await this.ensureFieldMutable(validation.field_id);
    await this.softDelete('form_field_validations', id, actor.username);
    return ServiceResponse.empty('Field validation deleted successfully');
  }

  async upsertScoring(fieldId: string, dto: UpsertScoringDto, actor: AuthUser) {
    const field = await this.ensureFieldMutable(fieldId);
    if (dto.scoring_type === 'numeric' && field.field_type !== 'number') {
      throw new BadRequestException(
        'Numeric scoring can only be used with number fields',
      );
    }
    if (
      dto.scoring_type === 'option' &&
      !['radio', 'checkbox', 'dropdown', 'yes_no'].includes(field.field_type)
    ) {
      throw new BadRequestException(
        'Option scoring requires an option-based field',
      );
    }
    if (
      dto.min_score != null &&
      dto.max_score != null &&
      dto.max_score < dto.min_score
    ) {
      throw new BadRequestException(
        'max_score must be greater than or equal to min_score',
      );
    }
    const existing = await this.prisma.form_field_scoring.findFirst({
      where: { field_id: fieldId, is_active: true },
      select: { id: true, weight: true },
    });
    const otherScoringRows = await this.prisma.form_field_scoring.findMany({
      where: {
        is_active: true,
        field_id: { not: fieldId },
        form_fields: {
          is_active: true,
          form_sections: {
            form_version_id: field.form_sections.form_version_id,
            is_active: true,
          },
        },
      },
      select: { weight: true },
    });
    const totalWeight = otherScoringRows.reduce(
      (sum, item) => sum + Number(item.weight ?? 0),
      Number(dto.weight ?? existing?.weight ?? 0),
    );
    if (totalWeight > 100.001) {
      throw new BadRequestException(
        `Total field scoring weight cannot exceed 100 (current total: ${Number(totalWeight.toFixed(2))})`,
      );
    }
    const data = {
      ...dto,
      min_score: dto.min_score,
      max_score: dto.max_score,
      weight: dto.weight,
      can_use_decimal: dto.can_use_decimal ?? false,
    };
    const row = existing
      ? await this.prisma.form_field_scoring.update({
          where: { id: existing.id },
          data: { ...data, updated_by: actor.username, updated_at: nowLocal() },
        })
      : await this.prisma.form_field_scoring.create({
          data: {
            field_id: fieldId,
            ...data,
            created_by: actor.username,
            created_at: nowLocal(),
          },
        });
    return ServiceResponse.ok(row, 'Field scoring saved successfully');
  }

  async removeScoring(fieldId: string, actor: AuthUser) {
    await this.ensureFieldMutable(fieldId);
    const row = await this.prisma.form_field_scoring.findFirst({
      where: { field_id: fieldId, is_active: true },
      select: { id: true },
    });
    if (!row) throw new NotFoundException('Field scoring not found');
    await this.softDelete('form_field_scoring', row.id, actor.username);
    return ServiceResponse.empty('Field scoring deleted successfully');
  }

  async createOption(fieldId: string, dto: CreateOptionDto, actor: AuthUser) {
    const field = await this.ensureFieldMutable(fieldId);
    if (
      !['radio', 'checkbox', 'dropdown', 'yes_no'].includes(field.field_type)
    ) {
      throw new BadRequestException(
        'Options can only be added to option-based fields',
      );
    }
    const row = await this.write(() =>
      this.prisma.form_field_options.create({
        data: {
          field_id: fieldId,
          ...dto,
          value: dto.value ?? null,
          score: dto.score,
          sort_order: dto.sort_order ?? 1,
          created_by: actor.username,
          created_at: nowLocal(),
        },
      }),
    );
    return ServiceResponse.created(row, 'Field option created successfully');
  }

  async updateOption(id: string, dto: UpdateOptionDto, actor: AuthUser) {
    const option = await this.requireOption(id);
    await this.ensureFieldMutable(option.field_id);
    const row = await this.write(() =>
      this.prisma.form_field_options.update({
        where: { id },
        data: { ...dto, updated_by: actor.username, updated_at: nowLocal() },
      }),
    );
    return ServiceResponse.ok(row, 'Field option updated successfully');
  }

  async removeOption(id: string, actor: AuthUser) {
    const option = await this.requireOption(id);
    await this.ensureFieldMutable(option.field_id);
    await this.softDelete('form_field_options', id, actor.username);
    return ServiceResponse.empty('Field option deleted successfully');
  }

  async createCondition(
    sourceFieldId: string,
    dto: CreateConditionDto,
    actor: AuthUser,
  ) {
    const source = await this.requireField(sourceFieldId);
    const target = await this.requireField(dto.target_field_id);
    const versionId = source.form_sections.form_version_id;
    await this.ensureVersionMutable(versionId);
    if (sourceFieldId === dto.target_field_id) {
      throw new BadRequestException(
        'source_field_id and target_field_id must differ',
      );
    }
    if (target.form_sections.form_version_id !== versionId) {
      throw new BadRequestException(
        'Condition fields must belong to the same form version',
      );
    }
    this.validateCondition(dto.operator, dto.compare_value);
    const row = await this.prisma.form_field_conditions.create({
      data: {
        source_field_id: sourceFieldId,
        ...dto,
        compare_value: dto.compare_value ?? null,
        sort_order: dto.sort_order ?? 1,
        created_by: actor.username,
        created_at: nowLocal(),
      },
    });
    return ServiceResponse.created(row, 'Field condition created successfully');
  }

  async updateCondition(id: string, dto: UpdateConditionDto, actor: AuthUser) {
    const condition = await this.requireCondition(id);
    const source = await this.requireField(condition.source_field_id);
    await this.ensureVersionMutable(source.form_sections.form_version_id);
    if (dto.target_field_id) {
      const target = await this.requireField(dto.target_field_id);
      if (dto.target_field_id === condition.source_field_id) {
        throw new BadRequestException(
          'source_field_id and target_field_id must differ',
        );
      }
      if (
        target.form_sections.form_version_id !==
        source.form_sections.form_version_id
      ) {
        throw new BadRequestException(
          'Condition fields must belong to the same form version',
        );
      }
    }
    this.validateCondition(
      dto.operator ?? condition.operator,
      dto.compare_value === undefined
        ? condition.compare_value
        : dto.compare_value,
    );
    const row = await this.prisma.form_field_conditions.update({
      where: { id },
      data: { ...dto, updated_by: actor.username, updated_at: nowLocal() },
    });
    return ServiceResponse.ok(row, 'Field condition updated successfully');
  }

  async removeCondition(id: string, actor: AuthUser) {
    const condition = await this.requireCondition(id);
    await this.ensureFieldMutable(condition.source_field_id);
    await this.softDelete('form_field_conditions', id, actor.username);
    return ServiceResponse.empty('Field condition deleted successfully');
  }

  async cloneVersionSchema(
    tx: Tx,
    sourceVersionId: string,
    targetVersionId: string,
    username: string,
  ): Promise<void> {
    const source = await tx.form_versions.findFirst({
      where: { id: sourceVersionId, is_active: true },
      include: fullVersionInclude,
    });
    if (!source) throw new NotFoundException('Source form version not found');
    const fieldIds = new Map<string, string>();
    for (const section of source.form_sections) {
      const newSection = await tx.form_sections.create({
        data: {
          form_version_id: targetVersionId,
          label: section.label,
          description: section.description,
          sort_order: section.sort_order,
          created_by: username,
          created_at: nowLocal(),
        },
      });
      for (const field of section.form_fields) {
        const newField = await tx.form_fields.create({
          data: {
            form_section_id: newSection.id,
            field_code: field.field_code,
            field_type: field.field_type,
            label: field.label,
            description: field.description,
            placeholder: field.placeholder,
            default_value: field.default_value,
            is_required: field.is_required,
            is_read_only: field.is_read_only,
            sort_order: field.sort_order,
            created_by: username,
            created_at: nowLocal(),
          },
        });
        fieldIds.set(field.id, newField.id);
        if (field.form_field_validations.length) {
          await tx.form_field_validations.createMany({
            data: field.form_field_validations.map((item) => ({
              field_id: newField.id,
              validation_type: item.validation_type,
              value_text: item.value_text,
              value_number: item.value_number,
              error_message: item.error_message,
              created_by: username,
              created_at: nowLocal(),
            })),
          });
        }
        if (field.form_field_scoring?.is_active) {
          const item = field.form_field_scoring;
          await tx.form_field_scoring.create({
            data: {
              field_id: newField.id,
              scoring_type: item.scoring_type,
              min_score: item.min_score,
              max_score: item.max_score,
              weight: item.weight,
              can_use_decimal: item.can_use_decimal,
              created_by: username,
              created_at: nowLocal(),
            },
          });
        }
        if (field.form_field_options.length) {
          await tx.form_field_options.createMany({
            data: field.form_field_options.map((item) => ({
              field_id: newField.id,
              option_code: item.option_code,
              label: item.label,
              value: item.value,
              score: item.score,
              sort_order: item.sort_order,
              created_by: username,
              created_at: nowLocal(),
            })),
          });
        }
      }
    }
    for (const section of source.form_sections) {
      for (const field of section.form_fields) {
        const conditions =
          field.form_field_conditions_form_field_conditions_source_field_idToform_fields;
        for (const item of conditions) {
          const sourceId = fieldIds.get(item.source_field_id);
          const targetId = fieldIds.get(item.target_field_id);
          if (sourceId && targetId) {
            await tx.form_field_conditions.create({
              data: {
                source_field_id: sourceId,
                target_field_id: targetId,
                operator: item.operator,
                compare_value: item.compare_value,
                action_type: item.action_type,
                sort_order: item.sort_order,
                created_by: username,
                created_at: nowLocal(),
              },
            });
          }
        }
      }
    }
    for (const rubric of source.rubrics) {
      const newRubric = await tx.rubrics.create({
        data: {
          status_id: rubric.status_id,
          form_version_id: targetVersionId,
          name: rubric.name,
          description: rubric.description,
          formula_type: rubric.formula_type,
          pass_threshold: rubric.pass_threshold,
          created_by: username,
          created_at: nowLocal(),
        },
      });
      for (const criterion of rubric.rubric_criteria) {
        const newCriterion = await tx.rubric_criteria.create({
          data: {
            rubric_id: newRubric.id,
            field_id: criterion.field_id
              ? (fieldIds.get(criterion.field_id) ?? null)
              : null,
            label: criterion.label,
            description: criterion.description,
            weight: criterion.weight,
            sort_order: criterion.sort_order,
            created_by: username,
            created_at: nowLocal(),
          },
        });
        if (criterion.rubric_levels.length) {
          await tx.rubric_levels.createMany({
            data: criterion.rubric_levels.map((item) => ({
              rubric_criteria_id: newCriterion.id,
              level_no: item.level_no,
              score: item.score,
              label: item.label,
              description: item.description,
              sort_order: item.sort_order,
              created_by: username,
              created_at: nowLocal(),
            })),
          });
        }
      }
    }
  }

  private mapForm(row: FormRow) {
    const { form_tag_maps, form_versions, ...form } = row;
    return {
      ...form,
      tags: form_tag_maps.map((item) => item.form_tags),
      versions: form_versions,
    };
  }

  private async getForm(id: string) {
    const row = await this.prisma.forms.findFirst({
      where: { id, is_active: true },
      select: formSelect,
    });
    if (!row) throw new NotFoundException('Form not found');
    return row;
  }

  private async getVersionRow(id: string): Promise<FullVersionRow> {
    const row = await this.prisma.form_versions.findFirst({
      where: { id, is_active: true, forms: { is_active: true } },
      include: fullVersionInclude,
    });
    if (!row) throw new NotFoundException('Form version not found');
    for (const section of row.form_sections) {
      for (const field of section.form_fields) {
        if (field.form_field_scoring && !field.form_field_scoring.is_active) {
          field.form_field_scoring = null;
        }
      }
    }
    return row;
  }

  private collectReadinessIssues(version: FullVersionRow) {
    const issues: Array<{ code: string; path: string; message: string }> = [];
    if (!version.form_sections.length) {
      issues.push({
        code: 'NO_SECTIONS',
        path: 'sections',
        message: 'Version must contain at least one section',
      });
    }
    const fields = version.form_sections.flatMap(
      (section) => section.form_fields,
    );
    if (!fields.length) {
      issues.push({
        code: 'NO_FIELDS',
        path: 'sections.fields',
        message: 'Version must contain at least one field',
      });
    }
    const optionTypes = new Set(['radio', 'checkbox', 'dropdown', 'yes_no']);
    for (const field of fields) {
      const path = `fields.${field.id}`;
      if (
        optionTypes.has(field.field_type) &&
        !field.form_field_options.length
      ) {
        issues.push({
          code: 'OPTIONS_REQUIRED',
          path: `${path}.options`,
          message: `Field ${field.field_code} requires at least one option`,
        });
      }
      if (
        field.form_field_scoring?.scoring_type === 'option' &&
        field.form_field_options.some((option) => option.score == null)
      ) {
        issues.push({
          code: 'OPTION_SCORE_REQUIRED',
          path: `${path}.options`,
          message: `Every option of scored field ${field.field_code} must have a score`,
        });
      }
    }
    const scoredFields = fields.filter(
      (field) => field.form_field_scoring?.is_active,
    );
    const totalFieldScoringWeight = scoredFields.reduce(
      (sum, field) => sum + Number(field.form_field_scoring?.weight ?? 0),
      0,
    );
    if (
      scoredFields.length > 0 &&
      Math.abs(totalFieldScoringWeight - 100) > 0.001
    ) {
      issues.push({
        code: 'FIELD_SCORING_WEIGHT_NOT_100',
        path: 'fields.scoring.weight',
        message: `Total active field scoring weight must equal 100 (current total: ${Number(totalFieldScoringWeight.toFixed(2))})`,
      });
    }
    for (const rubric of version.rubrics) {
      const path = `rubrics.${rubric.id}`;
      if (!rubric.rubric_criteria.length) {
        issues.push({
          code: 'RUBRIC_CRITERIA_REQUIRED',
          path: `${path}.criteria`,
          message: `Rubric ${rubric.name} requires at least one criterion`,
        });
      }
      if (rubric.formula_type.startsWith('weighted')) {
        const total = rubric.rubric_criteria.reduce(
          (sum, criterion) => sum + Number(criterion.weight),
          0,
        );
        if (Math.abs(total - 100) > 0.001) {
          issues.push({
            code: 'RUBRIC_WEIGHT_NOT_100',
            path: `${path}.criteria.weight`,
            message: `Weighted rubric ${rubric.name} must have a total weight of 100`,
          });
        }
      }
      for (const criterion of rubric.rubric_criteria) {
        if (!criterion.rubric_levels.length) {
          issues.push({
            code: 'RUBRIC_LEVELS_REQUIRED',
            path: `${path}.criteria.${criterion.id}.levels`,
            message: `Criterion ${criterion.label} requires at least one level`,
          });
        }
      }
    }
    return issues;
  }

  private async validateFormReferences(dto: Partial<CreateFormDto>) {
    if (dto.status_id) await this.requireStatus(dto.status_id);
    if (dto.department_id) {
      const row = await this.prisma.departments.findFirst({
        where: { id: dto.department_id, is_active: true },
        select: { id: true },
      });
      if (!row) throw new NotFoundException('Department not found');
    }
    if (dto.form_category_id) {
      await this.requireActive(
        'form_categories',
        dto.form_category_id,
        'Form category',
      );
    }
    if (dto.initial_version_status_id)
      await this.requireStatus(dto.initial_version_status_id);
  }

  private async requireStatus(id: string) {
    const row = await this.prisma.statuses.findFirst({
      where: { id, is_active: true },
      select: { id: true },
    });
    if (!row) throw new NotFoundException('Status not found');
  }

  private async requireTags(ids: string[]) {
    const count = await this.prisma.form_tags.count({
      where: { id: { in: ids }, is_active: true },
    });
    if (count !== ids.length)
      throw new NotFoundException('One or more form tags not found');
  }

  private async replaceTagsTx(
    tx: Tx,
    formId: string,
    tagIds: string[],
    username: string,
  ) {
    await tx.form_tag_maps.updateMany({
      where: { form_id: formId, is_active: true },
      data: { is_active: false, updated_by: username, updated_at: nowLocal() },
    });
    for (const tagId of tagIds) {
      const inactive = await tx.form_tag_maps.findFirst({
        where: { form_id: formId, tag_id: tagId, is_active: false },
        orderBy: { created_at: 'desc' },
        select: { id: true },
      });
      if (inactive) {
        await tx.form_tag_maps.update({
          where: { id: inactive.id },
          data: {
            is_active: true,
            updated_by: username,
            updated_at: nowLocal(),
          },
        });
      } else {
        await tx.form_tag_maps.create({
          data: {
            form_id: formId,
            tag_id: tagId,
            created_by: username,
            created_at: nowLocal(),
          },
        });
      }
    }
  }

  private async requireVersion(id: string) {
    const row = await this.prisma.form_versions.findFirst({
      where: { id, is_active: true, forms: { is_active: true } },
      select: { id: true, form_id: true, published_at: true },
    });
    if (!row) throw new NotFoundException('Form version not found');
    return row;
  }

  private async ensureVersionMutable(id: string) {
    const row = await this.requireVersion(id);
    if (row.published_at) {
      throw new BadRequestException(
        'Published form versions are immutable; clone a new version',
      );
    }
    const assignments = await this.prisma.evaluation_assignments.count({
      where: { form_version_id: id, is_active: true },
    });
    if (assignments) {
      throw new BadRequestException(
        'Form versions used by assignments are immutable; clone a new version',
      );
    }
    return row;
  }

  private async requireSection(id: string) {
    const row = await this.prisma.form_sections.findFirst({
      where: { id, is_active: true },
      select: { id: true, form_version_id: true },
    });
    if (!row) throw new NotFoundException('Form section not found');
    return row;
  }

  private async requireField(id: string) {
    const row = await this.prisma.form_fields.findFirst({
      where: { id, is_active: true },
      select: {
        id: true,
        form_section_id: true,
        field_type: true,
        form_sections: { select: { form_version_id: true } },
      },
    });
    if (!row) throw new NotFoundException('Form field not found');
    return row;
  }

  private async ensureFieldMutable(id: string) {
    const field = await this.requireField(id);
    await this.ensureVersionMutable(field.form_sections.form_version_id);
    return field;
  }

  private async requireValidation(id: string) {
    const row = await this.prisma.form_field_validations.findFirst({
      where: { id, is_active: true },
    });
    if (!row) throw new NotFoundException('Field validation not found');
    return row;
  }

  private async requireOption(id: string) {
    const row = await this.prisma.form_field_options.findFirst({
      where: { id, is_active: true },
    });
    if (!row) throw new NotFoundException('Field option not found');
    return row;
  }

  private async requireCondition(id: string) {
    const row = await this.prisma.form_field_conditions.findFirst({
      where: { id, is_active: true },
    });
    if (!row) throw new NotFoundException('Field condition not found');
    return row;
  }

  private validateValidation(dto: {
    validation_type?: string;
    value_number?: unknown;
    value_text?: string | null;
  }) {
    const numeric = ['min_length', 'max_length', 'min', 'max'].includes(
      dto.validation_type ?? '',
    );
    if (numeric && dto.value_number == null) {
      throw new BadRequestException(
        'value_number is required for numeric validation rules',
      );
    }
    if (dto.validation_type === 'regex' && !dto.value_text) {
      throw new BadRequestException(
        'value_text is required for regex validation',
      );
    }
  }

  private validateCondition(operator: string, compareValue?: string | null) {
    if (
      !['is_empty', 'is_not_empty'].includes(operator) &&
      (compareValue == null || compareValue === '')
    ) {
      throw new BadRequestException(
        'compare_value is required for this condition operator',
      );
    }
  }

  private async softDeleteFieldTx(tx: Tx, id: string, username: string) {
    await this.softDeleteFieldsTx(tx, [id], username);
  }

  private async softDeleteFieldsTx(
    tx: Tx,
    fieldIds: string[],
    username: string,
  ) {
    if (!fieldIds.length) return;

    const audit = {
      is_active: false,
      updated_by: username,
      updated_at: nowLocal(),
    };
    await tx.form_field_conditions.updateMany({
      where: {
        is_active: true,
        OR: [
          { source_field_id: { in: fieldIds } },
          { target_field_id: { in: fieldIds } },
        ],
      },
      data: audit,
    });
    await tx.form_field_validations.updateMany({
      where: { field_id: { in: fieldIds }, is_active: true },
      data: audit,
    });
    await tx.form_field_options.updateMany({
      where: { field_id: { in: fieldIds }, is_active: true },
      data: audit,
    });
    await tx.form_field_scoring.updateMany({
      where: { field_id: { in: fieldIds }, is_active: true },
      data: audit,
    });
    const criteria = await tx.rubric_criteria.findMany({
      where: { field_id: { in: fieldIds }, is_active: true },
      select: { id: true },
    });
    if (criteria.length) {
      await tx.rubric_levels.updateMany({
        where: {
          rubric_criteria_id: { in: criteria.map((item) => item.id) },
          is_active: true,
        },
        data: audit,
      });
      await tx.rubric_criteria.updateMany({
        where: { id: { in: criteria.map((item) => item.id) } },
        data: audit,
      });
    }
    await tx.form_fields.updateMany({
      where: { id: { in: fieldIds }, is_active: true },
      data: audit,
    });
  }

  private async requireActive(
    model: 'forms' | 'form_categories' | 'form_tags',
    id: string,
    label: string,
  ) {
    const args = {
      where: { id, is_active: true },
      select: { id: true },
    } as const;
    const row =
      model === 'forms'
        ? await this.prisma.forms.findFirst(args)
        : model === 'form_categories'
          ? await this.prisma.form_categories.findFirst(args)
          : await this.prisma.form_tags.findFirst(args);
    if (!row) throw new NotFoundException(`${label} not found`);
  }

  private async softDelete(
    model:
      | 'forms'
      | 'form_versions'
      | 'form_categories'
      | 'form_tags'
      | 'form_field_validations'
      | 'form_field_scoring'
      | 'form_field_options'
      | 'form_field_conditions',
    id: string,
    username: string,
  ): Promise<void> {
    const args = {
      where: { id },
      data: { is_active: false, updated_by: username, updated_at: nowLocal() },
    } as const;
    switch (model) {
      case 'forms':
        await this.prisma.forms.update(args);
        break;
      case 'form_versions':
        await this.prisma.form_versions.update(args);
        break;
      case 'form_categories':
        await this.prisma.form_categories.update(args);
        break;
      case 'form_tags':
        await this.prisma.form_tags.update(args);
        break;
      case 'form_field_validations':
        await this.prisma.form_field_validations.update(args);
        break;
      case 'form_field_scoring':
        await this.prisma.form_field_scoring.update(args);
        break;
      case 'form_field_options':
        await this.prisma.form_field_options.update(args);
        break;
      case 'form_field_conditions':
        await this.prisma.form_field_conditions.update(args);
        break;
    }
  }

  private async write<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002')
          throw new ConflictException('Duplicate active record');
        if (error.code === 'P2003')
          throw new BadRequestException('Invalid related record');
        if (error.code === 'P2028')
          throw new RequestTimeoutException(
            'Saving the form took too long. Please try again.',
          );
        if (error.code === 'P2024')
          throw new ServiceUnavailableException(
            'The database is busy. Please try again shortly.',
          );
      }
      throw error;
    }
  }
}
