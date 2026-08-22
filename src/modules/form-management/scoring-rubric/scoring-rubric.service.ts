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
import {
  CreateCriterionDto,
  CreateLevelDto,
  CreateRubricDto,
  RUBRIC_FORMULA_TYPES,
  UpdateCriterionDto,
  UpdateLevelDto,
  UpdateRubricDto,
} from './dto/scoring-rubric.dto';

const rubricInclude = {
  statuses: { select: { id: true, code: true, name: true } },
  form_versions: {
    select: {
      id: true,
      form_id: true,
      version_no: true,
      name: true,
      published_at: true,
    },
  },
  rubric_criteria: {
    where: { is_active: true },
    orderBy: [{ sort_order: 'asc' as const }, { created_at: 'asc' as const }],
    include: {
      rubric_levels: {
        where: { is_active: true },
        orderBy: [{ sort_order: 'asc' as const }, { level_no: 'asc' as const }],
      },
    },
  },
} satisfies Prisma.rubricsInclude;

@Injectable()
export class ScoringRubricService {
  constructor(private readonly prisma: PrismaService) {}

  metadata() {
    return ServiceResponse.ok({ formula_types: RUBRIC_FORMULA_TYPES });
  }

  async list(versionId: string) {
    await this.requireVersion(versionId);
    const rows = await this.prisma.rubrics.findMany({
      where: { form_version_id: versionId, is_active: true },
      include: rubricInclude,
      orderBy: { created_at: 'asc' },
    });
    return ServiceResponse.ok(rows, 'Rubrics retrieved successfully');
  }

  async findOne(id: string) {
    return ServiceResponse.ok(
      await this.getRubric(id),
      'Rubric retrieved successfully',
    );
  }

  async create(versionId: string, dto: CreateRubricDto, actor: AuthUser) {
    await this.ensureVersionMutable(versionId);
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

  async update(id: string, dto: UpdateRubricDto, actor: AuthUser) {
    const rubric = await this.requireRubric(id);
    await this.ensureVersionMutable(rubric.form_version_id);
    if (dto.status_id) await this.requireStatus(dto.status_id);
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
    await this.ensureVersionMutable(rubric.form_version_id);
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
    await this.ensureVersionMutable(rubric.form_version_id);
    if (dto.field_id)
      await this.requireFieldInVersion(dto.field_id, rubric.form_version_id);
    await this.ensureWeight(rubricId, dto.weight);
    const row = await this.prisma.rubric_criteria.create({
      data: {
        rubric_id: rubricId,
        ...dto,
        field_id: dto.field_id ?? null,
        description: dto.description ?? null,
        sort_order: dto.sort_order ?? 1,
        created_by: actor.username,
        created_at: nowLocal(),
      },
    });
    return ServiceResponse.created(
      row,
      'Rubric criterion created successfully',
    );
  }

  async updateCriterion(id: string, dto: UpdateCriterionDto, actor: AuthUser) {
    const criterion = await this.requireCriterion(id);
    const rubric = await this.requireRubric(criterion.rubric_id);
    await this.ensureVersionMutable(rubric.form_version_id);
    if (dto.field_id)
      await this.requireFieldInVersion(dto.field_id, rubric.form_version_id);
    if (dto.weight != null) await this.ensureWeight(rubric.id, dto.weight, id);
    const row = await this.prisma.rubric_criteria.update({
      where: { id },
      data: { ...dto, updated_by: actor.username, updated_at: nowLocal() },
    });
    return ServiceResponse.ok(row, 'Rubric criterion updated successfully');
  }

  async removeCriterion(id: string, actor: AuthUser) {
    const criterion = await this.requireCriterion(id);
    const rubric = await this.requireRubric(criterion.rubric_id);
    await this.ensureVersionMutable(rubric.form_version_id);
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
    await this.ensureVersionMutable(rubric.form_version_id);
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

  async updateLevel(id: string, dto: UpdateLevelDto, actor: AuthUser) {
    const level = await this.requireLevel(id);
    const criterion = await this.requireCriterion(level.rubric_criteria_id);
    const rubric = await this.requireRubric(criterion.rubric_id);
    await this.ensureVersionMutable(rubric.form_version_id);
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
    await this.ensureVersionMutable(rubric.form_version_id);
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
    const row = await this.prisma.rubrics.findFirst({
      where: { id, is_active: true },
      include: rubricInclude,
    });
    if (!row) throw new NotFoundException('Rubric not found');
    return row;
  }

  private async requireRubric(id: string) {
    const row = await this.prisma.rubrics.findFirst({
      where: { id, is_active: true },
      select: { id: true, form_version_id: true },
    });
    if (!row) throw new NotFoundException('Rubric not found');
    return row;
  }

  private async requireCriterion(id: string) {
    const row = await this.prisma.rubric_criteria.findFirst({
      where: { id, is_active: true },
      select: { id: true, rubric_id: true },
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
      select: { id: true, published_at: true },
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
      },
      select: { id: true },
    });
    if (!row)
      throw new BadRequestException(
        'Field does not belong to the rubric form version',
      );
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
