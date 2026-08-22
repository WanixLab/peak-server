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
import { ListFormsDto } from '../form-builder/dto/form-builder.dto';
import { FormBuilderService } from '../form-builder/form-builder.service';
import { InstantiateTemplateDto } from './dto/instantiate-template.dto';

@Injectable()
export class TemplateLibraryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly formBuilder: FormBuilderService,
  ) {}

  list(query: ListFormsDto) {
    return this.formBuilder.findAll({ ...query, is_template: true });
  }

  async findOne(id: string) {
    await this.requireTemplate(id);
    return this.formBuilder.findOne(id);
  }

  async instantiate(id: string, dto: InstantiateTemplateDto, actor: AuthUser) {
    const template = await this.requireTemplate(id);
    await this.validateReferences(dto);
    let source = dto.source_version_id
      ? await this.prisma.form_versions.findFirst({
          where: { id: dto.source_version_id, form_id: id, is_active: true },
          select: { id: true, name: true },
        })
      : await this.prisma.form_versions.findFirst({
          where: { form_id: id, is_active: true, published_at: { not: null } },
          orderBy: { version_no: 'desc' },
          select: { id: true, name: true },
        });
    if (!source && !dto.source_version_id) {
      source = await this.prisma.form_versions.findFirst({
        where: { form_id: id, is_active: true },
        orderBy: { version_no: 'desc' },
        select: { id: true, name: true },
      });
    }
    if (!source) throw new NotFoundException('Template form version not found');

    const tagIds =
      dto.tag_ids ?? template.form_tag_maps.map((item) => item.tag_id);
    if (tagIds.length) {
      const count = await this.prisma.form_tags.count({
        where: { id: { in: tagIds }, is_active: true },
      });
      if (count !== tagIds.length)
        throw new NotFoundException('One or more form tags not found');
    }

    let created: { formId: string; versionId: string };
    try {
      created = await this.prisma.$transaction(async (tx) => {
        const form = await tx.forms.create({
          data: {
            status_id: dto.status_id,
            department_id:
              dto.department_id === undefined
                ? template.department_id
                : dto.department_id,
            form_category_id:
              dto.form_category_id === undefined
                ? template.form_category_id
                : dto.form_category_id,
            code: dto.code,
            name: dto.name,
            description: dto.description ?? template.description,
            is_template: false,
            is_private: dto.is_private ?? true,
            created_by: actor.username,
            created_at: nowLocal(),
          },
        });
        if (tagIds.length) {
          await tx.form_tag_maps.createMany({
            data: tagIds.map((tag_id) => ({
              form_id: form.id,
              tag_id,
              created_by: actor.username,
              created_at: nowLocal(),
            })),
          });
        }
        const version = await tx.form_versions.create({
          data: {
            status_id: dto.version_status_id,
            form_id: form.id,
            version_no: 1,
            name: dto.version_name ?? source.name,
            description: `Created from template ${template.code}`,
            created_by: actor.username,
            created_at: nowLocal(),
          },
        });
        await this.formBuilder.cloneVersionSchema(
          tx,
          source.id,
          version.id,
          actor.username,
        );
        return { formId: form.id, versionId: version.id };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002')
          throw new ConflictException('Form code already exists');
        if (error.code === 'P2003')
          throw new BadRequestException('Invalid related record');
      }
      throw error;
    }

    const [form, version] = await Promise.all([
      this.formBuilder.findOne(created.formId),
      this.formBuilder.getVersion(created.versionId),
    ]);
    return ServiceResponse.created(
      { form: form.data, version: version.data },
      'Form created from template successfully',
    );
  }

  private async requireTemplate(id: string) {
    const row = await this.prisma.forms.findFirst({
      where: { id, is_active: true, is_template: true },
      select: {
        id: true,
        code: true,
        description: true,
        department_id: true,
        form_category_id: true,
        form_tag_maps: {
          where: { is_active: true },
          select: { tag_id: true },
        },
      },
    });
    if (!row) throw new NotFoundException('Form template not found');
    return row;
  }

  private async validateReferences(dto: InstantiateTemplateDto) {
    const statuses = await this.prisma.statuses.count({
      where: {
        id: { in: [dto.status_id, dto.version_status_id] },
        is_active: true,
      },
    });
    if (statuses !== new Set([dto.status_id, dto.version_status_id]).size) {
      throw new NotFoundException('Form or version status not found');
    }
    if (dto.department_id) {
      const found = await this.prisma.departments.count({
        where: { id: dto.department_id, is_active: true },
      });
      if (!found) throw new NotFoundException('Department not found');
    }
    if (dto.form_category_id) {
      const found = await this.prisma.form_categories.count({
        where: { id: dto.form_category_id, is_active: true },
      });
      if (!found) throw new NotFoundException('Form category not found');
    }
  }
}
