import {
  resolveStatusCodes,
  type ResolvedStatusCodes,
} from '../../../common/resolve-status-codes';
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
import { FormAccessService } from './form-access.service';
import {
  CONDITION_ACTIONS,
  CONDITION_OPERATORS,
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
  FORM_FIELD_TYPES,
  NUMERIC_FIELD_TYPES,
  OPTION_FIELD_TYPES,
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

/** Row returned by get_form_list(). */
interface FormListRow {
  id: string;
  code: string;
  name: string;
  description: string | null;
  is_template: boolean;
  is_private: boolean;
  is_active: boolean;
  status_id: string;
  status_code: string;
  status_name: string;
  department_id: string | null;
  department_code: string | null;
  department_name: string | null;
  form_category_id: string | null;
  category_name: string | null;
  tags: unknown[];
  versions: unknown[];
  can_manage: boolean;
  created_by: string;
  created_at: Date;
  updated_by: string | null;
  updated_at: Date | null;
  total_count: bigint;
}

/** Row returned by get_form_version_list(). */
interface FormVersionListRow {
  id: string;
  form_id: string;
  version_no: number;
  name: string;
  description: string | null;
  published_at: Date | null;
  is_active: boolean;
  status_id: string;
  status_code: string;
  status_name: string;
  created_by: string;
  created_at: Date;
  updated_by: string | null;
  updated_at: Date | null;
}

/**
 * error blocks publish / reactivate; warning is shown but does not block.
 * target = the page where the issue is fixed.
 */
export interface ReadinessIssue {
  code: string;
  path: string;
  message: string;
  severity: 'error' | 'warning';
  target: 'builder' | 'rubric';
}

const isBlockingIssue = (issue: ReadinessIssue) => issue.severity === 'error';

@Injectable()
export class FormBuilderService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: FormAccessService,
  ) {}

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

  async findAll(input: ListFormsDto, actor: AuthUser) {
    const query = await resolveStatusCodes(this.prisma, input);
    const access = await this.access.sqlParams(actor);
    const filters = Prisma.sql`
        actor_username       => ${access.username},
        actor_is_admin       => ${access.isAdmin},
        actor_department_ids => ${access.departmentIds}::uuid[],
        filter_status_id     => ${query.status_id ?? null}::uuid,
        filter_department_id => ${query.department_id ?? null}::uuid,
        filter_category_id   => ${query.form_category_id ?? null}::uuid,
        filter_tag_id        => ${query.tag_id ?? null}::uuid,
        filter_is_template   => ${query.is_template ?? null}::boolean,
        filter_is_private    => ${query.is_private ?? null}::boolean,
        show_archived        => ${query.archived ?? false}::boolean,
        search_keyword       => ${query.keyword ?? null}::text`;
    const rows = await this.prisma.$queryRaw<FormListRow[]>`
      SELECT * FROM get_form_list(
        ${filters},
        sort_by        => ${query.sort_field ?? 'created_at'}::text,
        sort_direction => ${query.sort_dir ?? 'desc'}::text,
        page_index     => ${query.page}::int,
        page_size      => ${query.page_size}::int
      )`;
    let total_count = Number(rows[0]?.total_count ?? 0);
    if (!rows.length && query.page > 0) {
      // Page past the end: still report the real total.
      const [first] = await this.prisma.$queryRaw<{ total_count: bigint }[]>`
        SELECT total_count FROM get_form_list(${filters}, page_size => 1)`;
      total_count = Number(first?.total_count ?? 0);
    }
    return ServiceResponse.ok(
      { items: rows.map((row) => this.mapFormListRow(row)), total_count },
      'Forms retrieved successfully',
    );
  }

  private mapFormListRow(row: FormListRow) {
    return {
      id: row.id,
      is_active: row.is_active,
      created_by: row.created_by,
      created_at: row.created_at,
      updated_by: row.updated_by,
      updated_at: row.updated_at,
      status_id: row.status_id,
      department_id: row.department_id,
      form_category_id: row.form_category_id,
      code: row.code,
      name: row.name,
      description: row.description,
      is_template: row.is_template,
      is_private: row.is_private,
      statuses: {
        id: row.status_id,
        code: row.status_code,
        name: row.status_name,
      },
      departments: row.department_id
        ? {
            id: row.department_id,
            code: row.department_code,
            name: row.department_name,
          }
        : null,
      form_categories: row.form_category_id
        ? { id: row.form_category_id, name: row.category_name }
        : null,
      tags: row.tags,
      versions: row.versions,
      can_manage: row.can_manage,
    };
  }

  async getFormsSummary(actor: AuthUser) {
    const s = await this.getSummaryCounts(actor);
    return ServiceResponse.ok(
      {
        total: s.form_total,
        active: s.form_active,
        draft: s.form_draft,
        templates: s.template_total,
        archived: s.form_archived,
      },
      'Form summary retrieved successfully',
    );
  }

  /** Form and template counts from get_form_summary (numbers, not bigint). */
  async getSummaryCounts(actor: AuthUser) {
    const access = await this.access.sqlParams(actor);
    const [row] = await this.prisma.$queryRaw<Record<string, bigint>[]>`
      SELECT * FROM get_form_summary(
        actor_username       => ${access.username},
        actor_is_admin       => ${access.isAdmin},
        actor_department_ids => ${access.departmentIds}::uuid[]
      )`;
    return Object.fromEntries(
      Object.entries(row ?? {}).map(([key, value]) => [key, Number(value)]),
    ) as Record<
      | 'form_total'
      | 'form_active'
      | 'form_draft'
      | 'form_archived'
      | 'template_total'
      | 'template_ready'
      | 'template_shared'
      | 'template_archived',
      number
    >;
  }

  async findOne(id: string, actor: AuthUser) {
    const access = await this.access.sqlParams(actor);
    const [row] = await this.prisma.$queryRaw<FormListRow[]>`
      SELECT * FROM get_form_list(
        actor_username       => ${access.username},
        actor_is_admin       => ${access.isAdmin},
        actor_department_ids => ${access.departmentIds}::uuid[],
        filter_form_id       => ${id}::uuid,
        page_size            => 1
      )`;
    if (!row) throw new NotFoundException('Form not found');
    return ServiceResponse.ok(
      this.mapFormListRow(row),
      'Form retrieved successfully',
    );
  }

  async create(input: CreateFormDto, actor: AuthUser) {
    const dto = await resolveStatusCodes(this.prisma, input);
    await this.access.assertDepartmentWritable(dto.department_id, actor);
    await this.validateFormReferences(dto);
    const formStatus = await this.requireStatus(dto.status_id);
    if (formStatus.code !== 'DRAFT') {
      throw new BadRequestException('New form status must be DRAFT');
    }
    if (dto.initial_version_status_id) {
      const initialStatus = await this.requireStatus(
        dto.initial_version_status_id,
      );
      if (initialStatus.code !== 'DRAFT') {
        throw new BadRequestException('Initial version status must be DRAFT');
      }
    }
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
              description: dto.initial_version_description ?? null,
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

  async update(id: string, input: UpdateFormDto, actor: AuthUser) {
    const dto = await resolveStatusCodes(this.prisma, input);
    await this.access.assertWritable(id, actor);
    if (dto.is_template !== undefined) {
      throw new BadRequestException(
        'Form type cannot be changed after creation; clone the form as a template instead',
      );
    }
    if (dto.status_id) {
      throw new BadRequestException(
        'Form status must be changed through lifecycle endpoints',
      );
    }
    if (dto.department_id !== undefined)
      await this.access.assertDepartmentWritable(dto.department_id, actor);
    await this.requireActive('forms', id, 'Form');
    await this.validateFormReferences(dto);
    if (dto.tag_ids) await this.requireTags(dto.tag_ids);
    const {
      tag_ids,
      initial_version_name: _initialName,
      initial_version_description: _initialDescription,
      initial_version_status_id: _initialStatus,
      ...data
    } = dto;
    void _initialName;
    void _initialDescription;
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
    await this.access.assertWritable(id, actor);
    await this.requireActive('forms', id, 'Form');
    await this.requireTags(dto.tag_ids);
    await this.write(() =>
      this.prisma.$transaction((tx) =>
        this.replaceTagsTx(tx, id, dto.tag_ids, actor.username),
      ),
    );
    return this.findOne(id, actor);
  }

  async cloneAsTemplate(
    id: string,
    dto: CloneFormAsTemplateDto,
    actor: AuthUser,
  ) {
    await this.access.assertWritable(id, actor);
    const source = await this.getForm(id);
    if (source.is_template) {
      throw new BadRequestException('Source is already a template');
    }
    const sourceVersion = await this.requireVersion(dto.source_version_id);
    if (sourceVersion.form_id !== id) {
      throw new BadRequestException(
        'Source version does not belong to this form',
      );
    }
    const draftStatus = await this.requireStatusCode('DRAFT');
    const templateId = await this.write(() =>
      this.prisma.$transaction(
        async (tx) => {
          const template = await tx.forms.create({
            data: {
              status_id: draftStatus.id,
              department_id: source.department_id,
              form_category_id: source.form_category_id,
              code: `TPL-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
              name: dto.name,
              description: dto.description ?? source.description,
              is_template: true,
              is_private: dto.is_private ?? source.is_private,
              created_by: actor.username,
              created_at: nowLocal(),
            },
          });
          if (source.form_tag_maps.length) {
            await tx.form_tag_maps.createMany({
              data: source.form_tag_maps.map((item) => ({
                form_id: template.id,
                tag_id: item.form_tags.id,
                created_by: actor.username,
                created_at: nowLocal(),
              })),
            });
          }
          const version = await tx.form_versions.create({
            data: {
              form_id: template.id,
              status_id: draftStatus.id,
              version_no: 1,
              name: 'แม่แบบ v1',
              description: `สร้างจาก ${source.name} v${sourceVersion.version_no}`,
              created_by: actor.username,
              created_at: nowLocal(),
            },
          });
          await this.cloneVersionSchema(
            tx,
            dto.source_version_id,
            version.id,
            actor.username,
          );
          return template.id;
        },
        { maxWait: 5_000, timeout: 12_000 },
      ),
    );
    return ServiceResponse.created(
      { ...this.mapForm(await this.getForm(templateId)), can_manage: true },
      'Template created from form successfully',
    );
  }

  async remove(id: string, actor: AuthUser) {
    await this.access.assertWritable(id, actor);
    await this.requireActive('forms', id, 'Form');
    const used = await this.prisma.evaluation_assignments.count({
      where: { form_versions: { form_id: id }, is_active: true },
    });
    if (used)
      throw new BadRequestException('Cannot delete a form used by assignments');
    await this.softDelete('forms', id, actor.username);
    return ServiceResponse.empty('Form deleted successfully');
  }

  async archive(id: string, actor: AuthUser) {
    await this.access.assertWritable(id, actor);
    const archivedStatus = await this.requireStatusCode('ARCHIVED');
    await this.prisma.forms.update({
      where: { id },
      data: {
        status_id: archivedStatus.id,
        updated_by: actor.username,
        updated_at: nowLocal(),
      },
    });
    return this.findOne(id, actor);
  }

  async restore(id: string, actor: AuthUser) {
    await this.access.assertWritable(id, actor, { allowArchived: true });
    const form = await this.prisma.forms.findFirst({
      where: { id, is_active: true },
      select: { statuses: { select: { code: true } } },
    });
    if (!form || form.statuses.code !== 'ARCHIVED') {
      throw new BadRequestException('Form is not archived');
    }
    const hasActiveVersion = Boolean(
      await this.prisma.form_versions.findFirst({
        where: {
          form_id: id,
          is_active: true,
          published_at: { not: null },
          statuses: { code: { in: ['PUBLISHED', 'ACTIVE'] }, is_active: true },
        },
        select: { id: true },
      }),
    );
    const restoredStatus = await this.requireStatusCode(
      hasActiveVersion ? 'ACTIVE' : 'DRAFT',
    );
    await this.prisma.forms.update({
      where: { id },
      data: {
        status_id: restoredStatus.id,
        updated_by: actor.username,
        updated_at: nowLocal(),
      },
    });
    return this.findOne(id, actor);
  }

  async listVersions(formId: string, actor: AuthUser) {
    await this.access.assertReadable(formId, actor);
    await this.requireActive('forms', formId, 'Form');
    const rows = await this.prisma.$queryRaw<FormVersionListRow[]>`
      SELECT * FROM get_form_version_list(filter_form_id => ${formId}::uuid)`;
    return ServiceResponse.ok(
      rows.map(({ status_code, status_name, ...version }) => ({
        ...version,
        statuses: {
          id: version.status_id,
          code: status_code,
          name: status_name,
        },
      })),
      'Form versions retrieved successfully',
    );
  }

  async getVersion(id: string, actor?: AuthUser) {
    if (actor) {
      const version = await this.requireVersion(id);
      await this.access.assertReadable(version.form_id, actor);
    }
    return ServiceResponse.ok(
      await this.getVersionRow(id),
      'Form version schema retrieved successfully',
    );
  }

  async checkVersionReadiness(id: string, actor: AuthUser) {
    const versionAccess = await this.requireVersion(id);
    await this.access.assertWritable(versionAccess.form_id, actor);
    const version = await this.getVersionRow(id);
    const issues = this.collectReadinessIssues(version);
    return ServiceResponse.ok(
      {
        form_version_id: id,
        is_ready: !issues.some(isBlockingIssue),
        published_at: version.published_at,
        issues,
      },
      issues.some(isBlockingIssue)
        ? 'Form version is not ready for publish or assignment'
        : 'Form version is ready for publish and assignment',
    );
  }

  async createVersion(
    formId: string,
    input: CreateVersionDto,
    actor: AuthUser,
  ) {
    const dto = await resolveStatusCodes(this.prisma, input);
    await this.access.assertWritable(formId, actor);
    await this.requireActive('forms', formId, 'Form');
    const versionStatus = await this.requireStatus(dto.status_id);
    if (versionStatus.code !== 'DRAFT') {
      throw new BadRequestException('New version status must be DRAFT');
    }
    if (dto.source_version_id) {
      const sourceVersion = await this.requireVersion(dto.source_version_id);
      if (sourceVersion.form_id !== formId) {
        throw new BadRequestException(
          'Source version must belong to the same form',
        );
      }
    }
    const editableDraft = await this.prisma.form_versions.findFirst({
      where: {
        form_id: formId,
        is_active: true,
        published_at: null,
      },
      orderBy: { version_no: 'desc' },
      select: { id: true, version_no: true, name: true },
    });
    if (editableDraft) {
      throw new ConflictException({
        message: 'An editable draft version already exists',
        draft_version: editableDraft,
      });
    }
    const id = await this.write(() =>
      this.prisma.$transaction(
        async (tx) => {
          const aggregate = await tx.form_versions.aggregate({
            where: { form_id: formId },
            _max: { version_no: true },
          });
          const version = await tx.form_versions.create({
            data: {
              form_id: formId,
              status_id: dto.status_id,
              version_no:
                dto.version_no ?? (aggregate._max.version_no ?? 0) + 1,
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
        },
        { maxWait: 5_000, timeout: 12_000 },
      ),
    );
    const response = await this.getVersion(id);
    return ServiceResponse.created(
      response.data,
      'Form version created successfully',
    );
  }

  async updateVersion(id: string, input: UpdateVersionDto, actor: AuthUser) {
    const dto = await resolveStatusCodes(this.prisma, input);
    await this.ensureVersionMutable(id, actor);
    if (dto.status_id) {
      throw new BadRequestException(
        'Version status must be changed through lifecycle endpoints',
      );
    }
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
    await this.ensureVersionMutable(id, actor);
    const fieldCodes = new Set<string>();
    for (const section of dto.sections) {
      for (const field of section.fields) {
        if (fieldCodes.has(field.field_code)) {
          throw new BadRequestException(
            `Duplicate field_code: ${field.field_code}`,
          );
        }
        fieldCodes.add(field.field_code);
        if (
          OPTION_FIELD_TYPES.includes(field.field_type) &&
          !field.options?.length
        ) {
          throw new BadRequestException(
            `Field ${field.field_code} requires at least one option`,
          );
        }
        if (
          field.scoring?.scoring_type === 'numeric' &&
          !NUMERIC_FIELD_TYPES.includes(field.field_type)
        ) {
          throw new BadRequestException(
            `Numeric scoring can only be used with numeric field ${field.field_code}`,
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
                select: {
                  id: true,
                  field_code: true,
                  rubric_criteria: {
                    where: { is_active: true },
                    select: { id: true },
                  },
                },
              },
            },
          });
          // Every save recreates the fields, so carry rubric criteria over to
          // the new field with the same field_code — weights live only there.
          const criteriaByFieldCode = new Map(
            existingSections.flatMap((section) =>
              section.form_fields.map(
                (field) =>
                  [
                    field.field_code,
                    field.rubric_criteria.map((item) => item.id),
                  ] as const,
              ),
            ),
          );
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
                const criterionIds = criteriaByFieldCode.get(field.field_code);
                if (criterionIds?.length) {
                  await tx.rubric_criteria.updateMany({
                    where: { id: { in: criterionIds } },
                    data: {
                      field_id: createdField.id,
                      is_active: true,
                      updated_by: actor.username,
                      updated_at: nowLocal(),
                    },
                  });
                }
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

  async publishVersion(id: string, input: PublishVersionDto, actor: AuthUser) {
    const dto = await resolveStatusCodes(this.prisma, input);
    const mutableVersion = await this.ensureVersionMutable(id, actor);
    const publishStatus = await this.requireStatus(dto.status_id);
    if (publishStatus.code !== 'ACTIVE') {
      throw new BadRequestException('Published version status must be ACTIVE');
    }
    const issues = this.collectReadinessIssues(
      await this.getVersionRow(id),
    ).filter(isBlockingIssue);
    if (issues.length) {
      throw new BadRequestException({
        message: 'Form version is not ready to publish',
        issues,
      });
    }
    const inactiveStatus = await this.requireStatusCode('INACTIVE');
    await this.prisma.$transaction(async (tx) => {
      await tx.form_versions.updateMany({
        where: {
          form_id: mutableVersion.form_id,
          id: { not: id },
          is_active: true,
          published_at: { not: null },
          statuses: { code: { in: ['PUBLISHED', 'ACTIVE'] }, is_active: true },
        },
        data: {
          status_id: inactiveStatus.id,
          updated_by: actor.username,
          updated_at: nowLocal(),
        },
      });
      await tx.form_versions.update({
        where: { id },
        data: {
          status_id: publishStatus.id,
          published_at: nowLocal(),
          updated_by: actor.username,
          updated_at: nowLocal(),
        },
      });
      await tx.forms.update({
        where: { id: mutableVersion.form_id },
        data: {
          status_id: publishStatus.id,
          updated_by: actor.username,
          updated_at: nowLocal(),
        },
      });
    });
    return this.getVersion(id);
  }

  async deactivateVersion(id: string, actor: AuthUser) {
    const version = await this.requireVersion(id);
    await this.access.assertWritable(version.form_id, actor);
    if (!version.published_at) {
      throw new BadRequestException('Only published versions can be inactive');
    }
    const current = await this.prisma.form_versions.findFirst({
      where: { id, is_active: true },
      select: { statuses: { select: { code: true } } },
    });
    if (!['PUBLISHED', 'ACTIVE'].includes(current?.statuses.code ?? '')) {
      throw new BadRequestException('Version is not active');
    }
    const inactiveStatus = await this.requireStatusCode('INACTIVE');
    const draftStatus = await this.requireStatusCode('DRAFT');
    await this.prisma.$transaction(async (tx) => {
      await tx.form_versions.update({
        where: { id },
        data: {
          status_id: inactiveStatus.id,
          updated_by: actor.username,
          updated_at: nowLocal(),
        },
      });
      await tx.forms.update({
        where: { id: version.form_id },
        data: {
          status_id: draftStatus.id,
          updated_by: actor.username,
          updated_at: nowLocal(),
        },
      });
    });
    return this.getVersion(id);
  }

  async reactivateVersion(id: string, actor: AuthUser) {
    const version = await this.requireVersion(id);
    await this.access.assertWritable(version.form_id, actor);
    if (!version.published_at) {
      throw new BadRequestException(
        'Only previously published versions can be reactivated',
      );
    }
    const current = await this.prisma.form_versions.findFirst({
      where: { id, is_active: true },
      select: { statuses: { select: { code: true } } },
    });
    if (current?.statuses.code !== 'INACTIVE') {
      throw new BadRequestException(
        'Only inactive versions can be reactivated',
      );
    }
    const issues = this.collectReadinessIssues(
      await this.getVersionRow(id),
    ).filter(isBlockingIssue);
    if (issues.length) {
      throw new BadRequestException({
        message: 'Form version is not ready to reactivate',
        issues,
      });
    }

    const activeStatus = await this.requireStatusCode('ACTIVE');
    const inactiveStatus = await this.requireStatusCode('INACTIVE');
    await this.prisma.$transaction(async (tx) => {
      await tx.form_versions.updateMany({
        where: {
          form_id: version.form_id,
          id: { not: id },
          is_active: true,
          published_at: { not: null },
          statuses: { code: { in: ['PUBLISHED', 'ACTIVE'] }, is_active: true },
        },
        data: {
          status_id: inactiveStatus.id,
          updated_by: actor.username,
          updated_at: nowLocal(),
        },
      });
      await tx.form_versions.update({
        where: { id },
        data: {
          status_id: activeStatus.id,
          updated_by: actor.username,
          updated_at: nowLocal(),
        },
      });
      await tx.forms.update({
        where: { id: version.form_id },
        data: {
          status_id: activeStatus.id,
          updated_by: actor.username,
          updated_at: nowLocal(),
        },
      });
    });
    return this.getVersion(id);
  }

  async removeVersion(id: string, actor: AuthUser) {
    await this.ensureVersionMutable(id, actor);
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
    await this.ensureVersionMutable(versionId, actor);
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
    await this.ensureVersionMutable(section.form_version_id, actor);
    const row = await this.prisma.form_sections.update({
      where: { id },
      data: { ...dto, updated_by: actor.username, updated_at: nowLocal() },
    });
    return ServiceResponse.ok(row, 'Form section updated successfully');
  }

  async removeSection(id: string, actor: AuthUser) {
    const section = await this.requireSection(id);
    await this.ensureVersionMutable(section.form_version_id, actor);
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
    await this.ensureVersionMutable(section.form_version_id, actor);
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
    await this.ensureVersionMutable(field.form_sections.form_version_id, actor);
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
    await this.ensureVersionMutable(field.form_sections.form_version_id, actor);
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
    await this.ensureFieldMutable(fieldId, actor);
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
    await this.ensureFieldMutable(validation.field_id, actor);
    this.validateValidation({ ...validation, ...dto });
    const row = await this.prisma.form_field_validations.update({
      where: { id },
      data: { ...dto, updated_by: actor.username, updated_at: nowLocal() },
    });
    return ServiceResponse.ok(row, 'Field validation updated successfully');
  }

  async removeValidation(id: string, actor: AuthUser) {
    const validation = await this.requireValidation(id);
    await this.ensureFieldMutable(validation.field_id, actor);
    await this.softDelete('form_field_validations', id, actor.username);
    return ServiceResponse.empty('Field validation deleted successfully');
  }

  async upsertScoring(fieldId: string, dto: UpsertScoringDto, actor: AuthUser) {
    const field = await this.ensureFieldMutable(fieldId, actor);
    if (
      dto.scoring_type === 'numeric' &&
      !NUMERIC_FIELD_TYPES.includes(field.field_type)
    ) {
      throw new BadRequestException(
        'Numeric scoring can only be used with numeric fields',
      );
    }
    if (
      dto.scoring_type === 'option' &&
      !OPTION_FIELD_TYPES.includes(field.field_type)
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
    await this.ensureFieldMutable(fieldId, actor);
    const row = await this.prisma.form_field_scoring.findFirst({
      where: { field_id: fieldId, is_active: true },
      select: { id: true },
    });
    if (!row) throw new NotFoundException('Field scoring not found');
    await this.softDelete('form_field_scoring', row.id, actor.username);
    return ServiceResponse.empty('Field scoring deleted successfully');
  }

  async createOption(fieldId: string, dto: CreateOptionDto, actor: AuthUser) {
    const field = await this.ensureFieldMutable(fieldId, actor);
    if (!OPTION_FIELD_TYPES.includes(field.field_type)) {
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
    await this.ensureFieldMutable(option.field_id, actor);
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
    await this.ensureFieldMutable(option.field_id, actor);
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
    await this.ensureVersionMutable(versionId, actor);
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
    await this.ensureVersionMutable(
      source.form_sections.form_version_id,
      actor,
    );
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
    await this.ensureFieldMutable(condition.source_field_id, actor);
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
          scoring_mode: rubric.scoring_mode,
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
      // One SQL query instead of one per nested relation (~10 round trips).
      relationLoadStrategy: 'join',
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
    const issues: ReadinessIssue[] = [];
    const scoredFields = new Map(
      version.form_sections.flatMap((section) =>
        section.form_fields
          .filter((field) => Boolean(field.form_field_scoring?.is_active))
          .map((field) => [field.id, field] as const),
      ),
    );
    if (!version.form_sections.length) {
      issues.push({
        code: 'NO_SECTIONS',
        path: 'sections',
        message: 'Version must contain at least one section',
        severity: 'error',
        target: 'builder',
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
        severity: 'error',
        target: 'builder',
      });
    }
    const optionTypes = new Set(OPTION_FIELD_TYPES);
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
          severity: 'error',
          target: 'builder',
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
          severity: 'error',
          target: 'rubric',
        });
      }
    }
    if (!version.rubrics.length) {
      issues.push({
        code: 'RUBRIC_REQUIRED',
        path: 'rubrics',
        message:
          'Version has no rubric; it cannot be scored or used by an assignment',
        severity: 'warning',
        target: 'rubric',
      });
    }
    const mappedFieldIds = new Set(
      version.rubrics.flatMap((rubric) =>
        rubric.rubric_criteria.flatMap((criterion) =>
          criterion.field_id ? [criterion.field_id] : [],
        ),
      ),
    );
    for (const field of scoredFields.values()) {
      if (!mappedFieldIds.has(field.id)) {
        issues.push({
          code: 'SCORED_FIELD_NOT_MAPPED',
          path: `fields.${field.id}.scoring`,
          message: `Scored field ${field.field_code} is not linked to any rubric criterion, so its score is not counted`,
          severity: 'warning',
          target: 'rubric',
        });
      }
    }
    for (const rubric of version.rubrics) {
      const path = `rubrics.${rubric.id}`;
      const fieldMode = rubric.scoring_mode === 'FIELD';
      if (rubric.statuses.code !== 'ACTIVE') {
        issues.push({
          code: 'RUBRIC_NOT_ACTIVE',
          path: `${path}.status`,
          message: `Rubric ${rubric.name} is not ACTIVE, so assignments cannot use it after publishing`,
          severity: 'warning',
          target: 'rubric',
        });
      }
      if (!rubric.rubric_criteria.length) {
        issues.push({
          code: 'RUBRIC_CRITERIA_REQUIRED',
          path: `${path}.criteria`,
          message: `Rubric ${rubric.name} requires at least one criterion`,
          severity: 'error',
          target: 'rubric',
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
            severity: 'error',
            target: 'rubric',
          });
        }
      }
      for (const criterion of rubric.rubric_criteria) {
        const criterionPath = `${path}.criteria.${criterion.id}`;
        const field = criterion.field_id
          ? scoredFields.get(criterion.field_id)
          : undefined;
        if (fieldMode && !field) {
          issues.push({
            code: 'RUBRIC_FIELD_REQUIRED',
            path: criterionPath,
            message: `Criterion ${criterion.label} must be linked to a scored field`,
            severity: 'error',
            target: 'rubric',
          });
        }
        if (
          fieldMode &&
          field &&
          !(Number(field.form_field_scoring?.max_score ?? 0) > 0)
        ) {
          issues.push({
            code: 'FIELD_MAX_SCORE_REQUIRED',
            path: criterionPath,
            message: `Scored field ${field.field_code} of criterion ${criterion.label} needs a max score above 0`,
            severity: 'error',
            target: 'rubric',
          });
        }
        if (!fieldMode && !criterion.rubric_levels.length) {
          issues.push({
            code: 'RUBRIC_LEVELS_REQUIRED',
            path: criterionPath,
            message: `Criterion ${criterion.label} requires at least one rubric level`,
            severity: 'error',
            target: 'rubric',
          });
        }
        if (
          (fieldMode && criterion.rubric_levels.length) ||
          (!fieldMode && criterion.field_id)
        ) {
          issues.push({
            code: 'RUBRIC_SCORE_SOURCE_CONFLICT',
            path: criterionPath,
            message: `Criterion ${criterion.label} does not match the ${rubric.scoring_mode} scoring mode of rubric ${rubric.name}`,
            severity: 'error',
            target: 'rubric',
          });
        }
      }
    }
    return issues;
  }

  private async validateFormReferences(
    dto: Partial<ResolvedStatusCodes<CreateFormDto>>,
  ) {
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
      select: { id: true, code: true },
    });
    if (!row) throw new NotFoundException('Status not found');
    return row;
  }

  private async requireStatusCode(code: string) {
    const row = await this.prisma.statuses.findFirst({
      where: { code, is_active: true },
      select: { id: true, code: true },
    });
    if (!row) throw new NotFoundException(`Status ${code} not found`);
    return row;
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
      select: { id: true, form_id: true, version_no: true, published_at: true },
    });
    if (!row) throw new NotFoundException('Form version not found');
    return row;
  }

  private async ensureVersionMutable(id: string, actor: AuthUser) {
    const row = await this.requireVersion(id);
    await this.access.assertWritable(row.form_id, actor);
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

  private async ensureFieldMutable(id: string, actor: AuthUser) {
    const field = await this.requireField(id);
    await this.ensureVersionMutable(field.form_sections.form_version_id, actor);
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
    const numeric = ['min_length', 'max_length', 'min', 'max', 'step'].includes(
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
