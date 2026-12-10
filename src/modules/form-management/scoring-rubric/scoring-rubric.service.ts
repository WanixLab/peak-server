import { resolveStatusCodes } from '../../../common/resolve-status-codes';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { nowLocal } from '../../../common/time.util';
import { PrismaService } from '../../../database/prisma.service';
import { ServiceResponse } from '../../../response';
import type { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import { FormAccessService } from '../form-builder/form-access.service';
import {
  ApplyRubricLevelTemplateDto,
  CreateCriterionDto,
  CreateLevelDto,
  CreateRubricDto,
  RUBRIC_FORMULA_TYPES,
  RUBRIC_SCORING_MODES,
  RubricScoringMode,
  UpdateCriterionDto,
  UpdateCriterionFieldScoringDto,
  UpdateLevelDto,
  UpdateRubricDto,
} from './dto/scoring-rubric.dto';

type RubricLevelTemplateItem = {
  level_no: number;
  score: number;
  label: string;
  description: string;
};

const RUBRIC_LEVEL_TEMPLATES: Record<
  ApplyRubricLevelTemplateDto['template_code'],
  readonly RubricLevelTemplateItem[]
> = {
  five_level: [
    {
      level_no: 1,
      score: 1,
      label: 'ต้องปรับปรุงอย่างมาก',
      description:
        'ผลการดำเนินงานต่ำกว่าเกณฑ์อย่างชัดเจนและต้องได้รับการปรับปรุงเร่งด่วน',
    },
    {
      level_no: 2,
      score: 2,
      label: 'ต้องปรับปรุง',
      description: 'ผลการดำเนินงานยังต่ำกว่าเกณฑ์และมีประเด็นสำคัญที่ต้องพัฒนา',
    },
    {
      level_no: 3,
      score: 3,
      label: 'เป็นไปตามความคาดหวัง',
      description: 'ผลการดำเนินงานเป็นไปตามเกณฑ์และความคาดหวังที่กำหนด',
    },
    {
      level_no: 4,
      score: 4,
      label: 'ดีมาก',
      description: 'ผลการดำเนินงานสูงกว่าเกณฑ์และมีคุณภาพอย่างสม่ำเสมอ',
    },
    {
      level_no: 5,
      score: 5,
      label: 'ยอดเยี่ยม',
      description:
        'ผลการดำเนินงานโดดเด่น เกินความคาดหวัง และสร้างผลลัพธ์ชัดเจน',
    },
  ],
  three_level: [
    {
      level_no: 1,
      score: 1,
      label: 'ต้องปรับปรุง',
      description: 'ผลการดำเนินงานยังต่ำกว่าเกณฑ์ที่กำหนด',
    },
    {
      level_no: 2,
      score: 2,
      label: 'เป็นไปตามความคาดหวัง',
      description: 'ผลการดำเนินงานเป็นไปตามเกณฑ์ที่กำหนด',
    },
    {
      level_no: 3,
      score: 3,
      label: 'โดดเด่น',
      description: 'ผลการดำเนินงานสูงกว่าเกณฑ์และสร้างผลลัพธ์โดดเด่น',
    },
  ],
} as const;

/** Row returned by get_rubric_list(): one per rubric x criterion x level. */
interface RubricListRow {
  rubric_id: string;
  rubric_name: string;
  rubric_description: string | null;
  formula_type: string;
  scoring_mode: RubricScoringMode;
  pass_threshold: Prisma.Decimal | null;
  rubric_status_id: string;
  rubric_status_code: string;
  rubric_status_name: string;
  rubric_created_by: string;
  rubric_created_at: Date;
  rubric_updated_by: string | null;
  rubric_updated_at: Date | null;
  form_version_id: string;
  form_id: string;
  version_no: number;
  version_name: string;
  version_published_at: Date | null;
  criteria_id: string | null;
  criteria_field_id: string | null;
  criteria_label: string | null;
  criteria_description: string | null;
  criteria_weight: Prisma.Decimal | null;
  criteria_sort_order: number | null;
  criteria_created_by: string | null;
  criteria_created_at: Date | null;
  criteria_updated_by: string | null;
  criteria_updated_at: Date | null;
  level_id: string | null;
  level_no: number | null;
  level_score: Prisma.Decimal | null;
  level_label: string | null;
  level_description: string | null;
  level_sort_order: number | null;
  level_created_by: string | null;
  level_created_at: Date | null;
  level_updated_by: string | null;
  level_updated_at: Date | null;
}

/** Rebuild rubric -> criteria -> levels from flat rows (rows are pre-sorted). */
function groupRubricRows(rows: RubricListRow[]) {
  type Level = Record<string, unknown>;
  type Criterion = Record<string, unknown> & { rubric_levels: Level[] };
  type Rubric = Record<string, unknown> & { rubric_criteria: Criterion[] };
  const rubrics = new Map<string, Rubric>();
  const criteria = new Map<string, Criterion>();
  for (const row of rows) {
    let rubric = rubrics.get(row.rubric_id);
    if (!rubric) {
      rubric = {
        id: row.rubric_id,
        status_id: row.rubric_status_id,
        form_version_id: row.form_version_id,
        name: row.rubric_name,
        description: row.rubric_description,
        formula_type: row.formula_type,
        scoring_mode: row.scoring_mode,
        pass_threshold: row.pass_threshold,
        is_active: true,
        created_by: row.rubric_created_by,
        created_at: row.rubric_created_at,
        updated_by: row.rubric_updated_by,
        updated_at: row.rubric_updated_at,
        statuses: {
          id: row.rubric_status_id,
          code: row.rubric_status_code,
          name: row.rubric_status_name,
        },
        form_versions: {
          id: row.form_version_id,
          form_id: row.form_id,
          version_no: row.version_no,
          name: row.version_name,
          published_at: row.version_published_at,
        },
        rubric_criteria: [],
      };
      rubrics.set(row.rubric_id, rubric);
    }
    if (!row.criteria_id) continue;
    let criterion = criteria.get(row.criteria_id);
    if (!criterion) {
      criterion = {
        id: row.criteria_id,
        rubric_id: row.rubric_id,
        field_id: row.criteria_field_id,
        label: row.criteria_label,
        description: row.criteria_description,
        weight: row.criteria_weight,
        sort_order: row.criteria_sort_order,
        is_active: true,
        created_by: row.criteria_created_by,
        created_at: row.criteria_created_at,
        updated_by: row.criteria_updated_by,
        updated_at: row.criteria_updated_at,
        rubric_levels: [],
      };
      criteria.set(row.criteria_id, criterion);
      rubric.rubric_criteria.push(criterion);
    }
    if (!row.level_id) continue;
    criterion.rubric_levels.push({
      id: row.level_id,
      rubric_criteria_id: row.criteria_id,
      level_no: row.level_no,
      score: row.level_score,
      label: row.level_label,
      description: row.level_description,
      sort_order: row.level_sort_order,
      is_active: true,
      created_by: row.level_created_by,
      created_at: row.level_created_at,
      updated_by: row.level_updated_by,
      updated_at: row.level_updated_at,
    });
  }
  return [...rubrics.values()];
}

@Injectable()
export class ScoringRubricService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: FormAccessService,
  ) {}

  metadata() {
    return ServiceResponse.ok({
      formula_types: RUBRIC_FORMULA_TYPES,
      scoring_modes: RUBRIC_SCORING_MODES,
      level_templates: [
        { code: 'five_level', name: 'มาตรฐาน 5 ระดับ', level_count: 5 },
        { code: 'three_level', name: 'แบบย่อ 3 ระดับ', level_count: 3 },
      ],
    });
  }

  async list(versionId: string, actor: AuthUser) {
    const version = await this.requireVersion(versionId);
    await this.access.assertReadable(version.form_id, actor);
    const rows = await this.prisma.$queryRaw<RubricListRow[]>`
      SELECT * FROM get_rubric_list(filter_form_version_id => ${versionId}::uuid)`;
    return ServiceResponse.ok(
      groupRubricRows(rows),
      'Rubrics retrieved successfully',
    );
  }

  async findOne(id: string, actor: AuthUser) {
    const rubric = await this.requireRubric(id);
    const version = await this.requireVersion(rubric.form_version_id);
    await this.access.assertReadable(version.form_id, actor);
    return ServiceResponse.ok(
      await this.getRubric(id),
      'Rubric retrieved successfully',
    );
  }

  async create(versionId: string, input: CreateRubricDto, actor: AuthUser) {
    const dto = await resolveStatusCodes(this.prisma, input);
    await this.ensureVersionMutable(versionId, actor);
    await this.requireStatus(dto.status_id);
    const row = await this.prisma.rubrics.create({
      data: {
        form_version_id: versionId,
        ...dto,
        description: dto.description ?? null,
        pass_threshold: dto.pass_threshold,
        created_by: actor.username,
        created_at: nowLocal(),
      },
      select: { id: true },
    });
    return ServiceResponse.created(
      await this.getRubric(row.id),
      'Rubric created successfully',
    );
  }

  async update(id: string, input: UpdateRubricDto, actor: AuthUser) {
    const dto = await resolveStatusCodes(this.prisma, input);
    const rubric = await this.requireRubric(id);
    await this.ensureVersionMutable(rubric.form_version_id, actor);
    if (dto.status_id) await this.requireStatus(dto.status_id);
    if (dto.scoring_mode && dto.scoring_mode !== rubric.scoring_mode) {
      const criteria = await this.prisma.rubric_criteria.count({
        where: { rubric_id: id, is_active: true },
      });
      if (criteria) {
        throw new BadRequestException(
          'Rubric scoring mode is locked; remove all criteria before changing mode',
        );
      }
    }
    await this.prisma.rubrics.update({
      where: { id },
      data: { ...dto, updated_by: actor.username, updated_at: nowLocal() },
    });
    return ServiceResponse.ok(
      await this.getRubric(id),
      'Rubric updated successfully',
    );
  }

  async remove(id: string, actor: AuthUser) {
    const rubric = await this.requireRubric(id);
    await this.ensureVersionMutable(rubric.form_version_id, actor);
    const criteria = await this.prisma.rubric_criteria.findMany({
      where: { rubric_id: id, is_active: true },
      select: { id: true },
    });
    const audit = {
      is_active: false,
      updated_by: actor.username,
      updated_at: nowLocal(),
    };
    await this.prisma.$transaction([
      this.prisma.rubric_levels.updateMany({
        where: {
          rubric_criteria_id: { in: criteria.map((item) => item.id) },
          is_active: true,
        },
        data: audit,
      }),
      this.prisma.rubric_criteria.updateMany({
        where: { rubric_id: id, is_active: true },
        data: audit,
      }),
      this.prisma.rubrics.update({ where: { id }, data: audit }),
    ]);
    return ServiceResponse.empty('Rubric deleted successfully');
  }

  async createCriterion(
    rubricId: string,
    dto: CreateCriterionDto,
    actor: AuthUser,
  ) {
    const rubric = await this.requireRubric(rubricId);
    await this.ensureVersionMutable(rubric.form_version_id, actor);
    this.ensureCriterionMatchesMode(rubric.scoring_mode, dto.field_id);
    if (rubric.scoring_mode === 'FIELD' && dto.level_template_code) {
      throw new BadRequestException(
        'Level templates can only be used with rubric-level criteria',
      );
    }
    if (dto.field_id) {
      await this.requireFieldInVersion(dto.field_id, rubric.form_version_id);
      await this.ensureCriterionFieldUnique(rubricId, dto.field_id);
    }
    const weight = dto.weight;
    await this.ensureWeight(rubricId, weight);
    const { level_template_code: templateCode, ...criterionDto } = dto;
    const row = await this.prisma.$transaction(async (tx) => {
      const criterion = await tx.rubric_criteria.create({
        data: {
          rubric_id: rubricId,
          ...criterionDto,
          field_id: dto.field_id ?? null,
          weight,
          description: dto.description ?? null,
          sort_order: dto.sort_order ?? 1,
          created_by: actor.username,
          created_at: nowLocal(),
        },
      });
      if (templateCode) {
        await tx.rubric_levels.createMany({
          data: RUBRIC_LEVEL_TEMPLATES[templateCode].map((level) => ({
            rubric_criteria_id: criterion.id,
            ...level,
            sort_order: level.level_no,
            created_by: actor.username,
            created_at: nowLocal(),
          })),
        });
      }
      return criterion;
    });
    return ServiceResponse.created(
      row,
      'Rubric criterion created successfully',
    );
  }

  async generateCriteriaFromFields(rubricId: string, actor: AuthUser) {
    const rubric = await this.requireRubric(rubricId);
    await this.ensureVersionMutable(rubric.form_version_id, actor);
    this.ensureRubricMode(rubric.scoring_mode, 'FIELD');
    const sections = await this.prisma.form_sections.findMany({
      where: {
        form_version_id: rubric.form_version_id,
        is_active: true,
      },
      orderBy: [{ sort_order: 'asc' }, { created_at: 'asc' }],
      select: {
        label: true,
        form_fields: {
          where: {
            is_active: true,
            form_field_scoring: { is: { is_active: true } },
          },
          orderBy: [{ sort_order: 'asc' }, { created_at: 'asc' }],
          select: { id: true, label: true, description: true },
        },
      },
    });
    const fields = sections.flatMap((section) =>
      section.form_fields.map((field) => ({
        ...field,
        sectionLabel: section.label,
      })),
    );
    // Same question text in several sections (e.g. "ระดับผลการประเมิน" in
    // every section) would give identical criteria: name those by section.
    const labelCount = new Map<string, number>();
    for (const field of fields) {
      labelCount.set(field.label, (labelCount.get(field.label) ?? 0) + 1);
    }
    const criterionLabel = (field: (typeof fields)[number]) =>
      (labelCount.get(field.label) ?? 0) > 1 && field.sectionLabel.trim()
        ? field.sectionLabel.trim().slice(0, 500)
        : field.label;
    if (!fields.length) {
      throw new BadRequestException(
        'No scored fields are available in this form version',
      );
    }
    const existing = await this.prisma.rubric_criteria.findMany({
      where: { rubric_id: rubricId, is_active: true },
      select: { id: true, field_id: true, weight: true },
    });
    const existingByField = new Map(
      existing
        .filter((item) => item.field_id)
        .map((item) => [item.field_id as string, item.id]),
    );
    // Existing criteria keep the weight set in the rubric; new ones split
    // whatever is left of 100 evenly (the last one absorbs rounding).
    const newFields = fields.filter((field) => !existingByField.has(field.id));
    const remaining = Math.max(
      0,
      100 - existing.reduce((sum, item) => sum + Number(item.weight), 0),
    );
    const share = newFields.length
      ? Math.floor((remaining / newFields.length) * 100) / 100
      : 0;
    const newWeight = (index: number) =>
      index === newFields.length - 1
        ? Number((remaining - share * (newFields.length - 1)).toFixed(2))
        : share;
    await this.prisma.$transaction(async (tx) => {
      for (const [index, field] of fields.entries()) {
        const criterionId = existingByField.get(field.id);
        if (criterionId) {
          await tx.rubric_criteria.update({
            where: { id: criterionId },
            data: {
              sort_order: index + 1,
              updated_by: actor.username,
              updated_at: nowLocal(),
            },
          });
        } else {
          await tx.rubric_criteria.create({
            data: {
              rubric_id: rubricId,
              field_id: field.id,
              label: criterionLabel(field),
              description: field.description,
              weight: newWeight(newFields.indexOf(field)),
              sort_order: index + 1,
              created_by: actor.username,
              created_at: nowLocal(),
            },
          });
        }
      }
    });
    return ServiceResponse.created(
      await this.getRubric(rubricId),
      'Rubric criteria generated from scored fields successfully',
    );
  }

  async updateCriterion(id: string, dto: UpdateCriterionDto, actor: AuthUser) {
    const criterion = await this.requireCriterion(id);
    const rubric = await this.requireRubric(criterion.rubric_id);
    await this.ensureVersionMutable(rubric.form_version_id, actor);
    const nextFieldId =
      dto.field_id === undefined ? criterion.field_id : dto.field_id;
    this.ensureCriterionMatchesMode(rubric.scoring_mode, nextFieldId);
    if (nextFieldId) {
      await this.requireFieldInVersion(nextFieldId, rubric.form_version_id);
      await this.ensureCriterionFieldUnique(rubric.id, nextFieldId, id);
      const levelCount = await this.prisma.rubric_levels.count({
        where: { rubric_criteria_id: id, is_active: true },
      });
      if (levelCount) {
        throw new BadRequestException(
          'A criterion with rubric levels cannot also use a field score',
        );
      }
    }
    if (dto.weight != null) await this.ensureWeight(rubric.id, dto.weight, id);
    const { level_template_code: _templateCode, ...criterionDto } = dto;
    void _templateCode;
    const row = await this.prisma.rubric_criteria.update({
      where: { id },
      data: {
        ...criterionDto,
        updated_by: actor.username,
        updated_at: nowLocal(),
      },
    });
    return ServiceResponse.ok(row, 'Rubric criterion updated successfully');
  }

  async updateCriterionFieldScoring(
    id: string,
    dto: UpdateCriterionFieldScoringDto,
    actor: AuthUser,
  ) {
    const criterion = await this.requireCriterion(id);
    if (!criterion.field_id) {
      throw new BadRequestException(
        'Only criteria linked to a scored field have field scoring',
      );
    }
    const fieldId = criterion.field_id;
    const rubric = await this.requireRubric(criterion.rubric_id);
    await this.ensureVersionMutable(rubric.form_version_id, actor);
    const scoring = await this.prisma.form_field_scoring.findFirst({
      where: { field_id: fieldId, is_active: true },
      select: { id: true, min_score: true, max_score: true },
    });
    if (!scoring) throw new NotFoundException('Field scoring not found');
    const min = dto.min_score === undefined ? scoring.min_score : dto.min_score;
    const max = dto.max_score === undefined ? scoring.max_score : dto.max_score;
    if (min != null && max != null && Number(max) < Number(min)) {
      throw new BadRequestException(
        'max_score must be greater than or equal to min_score',
      );
    }
    if (dto.options?.length) {
      const owned = await this.prisma.form_field_options.count({
        where: {
          id: { in: dto.options.map((item) => item.id) },
          field_id: fieldId,
          is_active: true,
        },
      });
      if (owned !== dto.options.length) {
        throw new BadRequestException(
          'Every option must belong to the field linked to this criterion',
        );
      }
    }
    const audit = { updated_by: actor.username, updated_at: nowLocal() };
    await this.prisma.$transaction([
      this.prisma.form_field_scoring.update({
        where: { id: scoring.id },
        data: {
          min_score: dto.min_score,
          max_score: dto.max_score,
          can_use_decimal: dto.can_use_decimal,
          ...audit,
        },
      }),
      ...(dto.options ?? []).map((item) =>
        this.prisma.form_field_options.update({
          where: { id: item.id },
          data: { score: item.score, ...audit },
        }),
      ),
    ]);
    const row = await this.prisma.form_fields.findFirst({
      where: { id: fieldId },
      select: {
        id: true,
        form_field_scoring: true,
        form_field_options: {
          where: { is_active: true },
          orderBy: { sort_order: 'asc' },
        },
      },
    });
    return ServiceResponse.ok(row, 'Field scoring updated successfully');
  }

  async removeCriterion(id: string, actor: AuthUser) {
    const criterion = await this.requireCriterion(id);
    const rubric = await this.requireRubric(criterion.rubric_id);
    await this.ensureVersionMutable(rubric.form_version_id, actor);
    const audit = {
      is_active: false,
      updated_by: actor.username,
      updated_at: nowLocal(),
    };
    await this.prisma.$transaction([
      this.prisma.rubric_levels.updateMany({
        where: { rubric_criteria_id: id, is_active: true },
        data: audit,
      }),
      this.prisma.rubric_criteria.update({ where: { id }, data: audit }),
    ]);
    return ServiceResponse.empty('Rubric criterion deleted successfully');
  }

  async createLevel(criterionId: string, dto: CreateLevelDto, actor: AuthUser) {
    const criterion = await this.requireCriterion(criterionId);
    const rubric = await this.requireRubric(criterion.rubric_id);
    await this.ensureVersionMutable(rubric.form_version_id, actor);
    this.ensureRubricMode(rubric.scoring_mode, 'LEVEL');
    const row = await this.write(() =>
      this.prisma.rubric_levels.create({
        data: {
          rubric_criteria_id: criterionId,
          ...dto,
          description: dto.description ?? null,
          sort_order: dto.sort_order ?? 1,
          created_by: actor.username,
          created_at: nowLocal(),
        },
      }),
    );
    return ServiceResponse.created(row, 'Rubric level created successfully');
  }

  async applyLevelTemplate(
    criterionId: string,
    dto: ApplyRubricLevelTemplateDto,
    actor: AuthUser,
  ) {
    const criterion = await this.requireCriterion(criterionId);
    const rubric = await this.requireRubric(criterion.rubric_id);
    await this.ensureVersionMutable(rubric.form_version_id, actor);
    this.ensureRubricMode(rubric.scoring_mode, 'LEVEL');
    const existingLevelCount = await this.prisma.rubric_levels.count({
      where: { rubric_criteria_id: criterionId, is_active: true },
    });
    if (existingLevelCount) {
      throw new BadRequestException(
        'Remove existing levels before applying a level template',
      );
    }
    const template = RUBRIC_LEVEL_TEMPLATES[dto.template_code];
    await this.prisma.rubric_levels.createMany({
      data: template.map((level) => ({
        rubric_criteria_id: criterionId,
        ...level,
        sort_order: level.level_no,
        created_by: actor.username,
        created_at: nowLocal(),
      })),
    });
    return ServiceResponse.created(
      await this.getRubric(rubric.id),
      'Rubric level template applied successfully',
    );
  }

  async updateLevel(id: string, dto: UpdateLevelDto, actor: AuthUser) {
    const level = await this.requireLevel(id);
    const criterion = await this.requireCriterion(level.rubric_criteria_id);
    const rubric = await this.requireRubric(criterion.rubric_id);
    await this.ensureVersionMutable(rubric.form_version_id, actor);
    const row = await this.write(() =>
      this.prisma.rubric_levels.update({
        where: { id },
        data: { ...dto, updated_by: actor.username, updated_at: nowLocal() },
      }),
    );
    return ServiceResponse.ok(row, 'Rubric level updated successfully');
  }

  async removeLevel(id: string, actor: AuthUser) {
    const level = await this.requireLevel(id);
    const criterion = await this.requireCriterion(level.rubric_criteria_id);
    const rubric = await this.requireRubric(criterion.rubric_id);
    await this.ensureVersionMutable(rubric.form_version_id, actor);
    await this.prisma.rubric_levels.update({
      where: { id },
      data: {
        is_active: false,
        updated_by: actor.username,
        updated_at: nowLocal(),
      },
    });
    return ServiceResponse.empty('Rubric level deleted successfully');
  }

  private async getRubric(id: string) {
    const rows = await this.prisma.$queryRaw<RubricListRow[]>`
      SELECT * FROM get_rubric_list(filter_rubric_id => ${id}::uuid)`;
    const [rubric] = groupRubricRows(rows);
    if (!rubric) throw new NotFoundException('Rubric not found');
    return rubric;
  }

  private async requireRubric(id: string) {
    const row = await this.prisma.rubrics.findFirst({
      where: { id, is_active: true },
      select: { id: true, form_version_id: true, scoring_mode: true },
    });
    if (!row) throw new NotFoundException('Rubric not found');
    return { ...row, scoring_mode: row.scoring_mode as RubricScoringMode };
  }

  private async requireCriterion(id: string) {
    const row = await this.prisma.rubric_criteria.findFirst({
      where: { id, is_active: true },
      select: { id: true, rubric_id: true, field_id: true },
    });
    if (!row) throw new NotFoundException('Rubric criterion not found');
    return row;
  }

  private async requireLevel(id: string) {
    const row = await this.prisma.rubric_levels.findFirst({
      where: { id, is_active: true },
      select: { id: true, rubric_criteria_id: true },
    });
    if (!row) throw new NotFoundException('Rubric level not found');
    return row;
  }

  private async requireVersion(id: string) {
    const row = await this.prisma.form_versions.findFirst({
      where: { id, is_active: true, forms: { is_active: true } },
      select: { id: true, form_id: true, published_at: true },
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
  }

  private async requireStatus(id: string) {
    const row = await this.prisma.statuses.findFirst({
      where: { id, is_active: true },
      select: { id: true },
    });
    if (!row) throw new NotFoundException('Status not found');
  }

  private async requireFieldInVersion(fieldId: string, versionId: string) {
    const row = await this.prisma.form_fields.findFirst({
      where: {
        id: fieldId,
        is_active: true,
        form_sections: { form_version_id: versionId, is_active: true },
        form_field_scoring: { is: { is_active: true } },
      },
      select: { id: true },
    });
    if (!row)
      throw new BadRequestException(
        'Field must belong to the rubric form version and have active scoring configuration',
      );
    return row;
  }

  private ensureRubricMode(
    current: RubricScoringMode,
    required: RubricScoringMode,
  ) {
    if (current !== required) {
      throw new BadRequestException(
        `This action requires a ${required} scoring rubric; this rubric uses ${current}`,
      );
    }
  }

  /** FIELD criteria must map a scored field; LEVEL criteria must not. */
  private ensureCriterionMatchesMode(
    mode: RubricScoringMode,
    fieldId: string | null | undefined,
  ) {
    if (mode === 'FIELD' && !fieldId) {
      throw new BadRequestException(
        'Criteria of a FIELD scoring rubric must be linked to a scored field',
      );
    }
    if (mode === 'LEVEL' && fieldId) {
      throw new BadRequestException(
        'Criteria of a LEVEL scoring rubric cannot be linked to a field',
      );
    }
  }

  private async ensureCriterionFieldUnique(
    rubricId: string,
    fieldId: string,
    excludeId?: string,
  ) {
    const duplicate = await this.prisma.rubric_criteria.findFirst({
      where: {
        rubric_id: rubricId,
        field_id: fieldId,
        is_active: true,
        id: excludeId ? { not: excludeId } : undefined,
      },
      select: { id: true },
    });
    if (duplicate) {
      throw new ConflictException(
        'This scored field is already used by another rubric criterion',
      );
    }
  }

  private async ensureWeight(
    rubricId: string,
    nextWeight: number,
    excludeId?: string,
  ) {
    const rows = await this.prisma.rubric_criteria.findMany({
      where: {
        rubric_id: rubricId,
        is_active: true,
        id: excludeId ? { not: excludeId } : undefined,
      },
      select: { weight: true },
    });
    const total =
      rows.reduce((sum, row) => sum + Number(row.weight), 0) + nextWeight;
    if (total > 100)
      throw new BadRequestException(
        'Total active criterion weight cannot exceed 100',
      );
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
      }
      throw error;
    }
  }
}
