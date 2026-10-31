import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import type { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';

interface FormAccessContext {
  username: string;
  isAdmin: boolean;
  departmentIds: string[];
}

@Injectable()
export class FormAccessService {
  constructor(private readonly prisma: PrismaService) {}

  async readableWhere(actor: AuthUser): Promise<Prisma.formsWhereInput> {
    const access = await this.getContext(actor);
    if (access.isAdmin) return {};
    return {
      OR: [
        { is_private: false },
        { created_by: access.username },
        ...(access.departmentIds.length
          ? [{ department_id: { in: access.departmentIds } }]
          : []),
      ],
    };
  }

  async writableWhere(actor: AuthUser): Promise<Prisma.formsWhereInput> {
    const access = await this.getContext(actor);
    if (access.isAdmin) return {};
    return {
      OR: [
        { created_by: access.username },
        ...(access.departmentIds.length
          ? [{ department_id: { in: access.departmentIds } }]
          : []),
      ],
    };
  }

  async assertReadable(formId: string, actor: AuthUser) {
    const row = await this.prisma.forms.findFirst({
      where: {
        id: formId,
        is_active: true,
        ...(await this.readableWhere(actor)),
      },
      select: { id: true },
    });
    if (!row) throw new NotFoundException('Form not found');
  }

  async manageableIds(formIds: string[], actor: AuthUser) {
    if (!formIds.length) return new Set<string>();
    const rows = await this.prisma.forms.findMany({
      where: {
        id: { in: formIds },
        is_active: true,
        ...(await this.writableWhere(actor)),
      },
      select: { id: true },
    });
    return new Set(rows.map((row) => row.id));
  }

  async canManage(formId: string, actor: AuthUser) {
    return (await this.manageableIds([formId], actor)).has(formId);
  }

  async assertWritable(
    formId: string,
    actor: AuthUser,
    options: { allowArchived?: boolean } = {},
  ) {
    const row = await this.prisma.forms.findFirst({
      where: {
        id: formId,
        is_active: true,
        ...(options.allowArchived
          ? {}
          : { statuses: { code: { not: 'ARCHIVED' }, is_active: true } }),
        ...(await this.writableWhere(actor)),
      },
      select: { id: true },
    });
    if (!row)
      throw new ForbiddenException(
        'You do not have permission to modify this form',
      );
  }

  async assertDepartmentWritable(
    departmentId: string | null | undefined,
    actor: AuthUser,
  ) {
    if (!departmentId) return;
    const access = await this.getContext(actor);
    if (access.isAdmin || access.departmentIds.includes(departmentId)) return;
    throw new ForbiddenException('Department is outside your permission scope');
  }

  /** Access context as SQL parameters for the get_form_* functions. */
  async sqlParams(actor: AuthUser) {
    const access = await this.getContext(actor);
    return {
      username: access.username,
      isAdmin: access.isAdmin,
      departmentIds: access.departmentIds,
    };
  }

  private async getContext(actor: AuthUser): Promise<FormAccessContext> {
    const user = await this.prisma.user.findFirst({
      where: { id: actor.userId, is_active: true },
      select: {
        username: true,
        user_types: { select: { code: true } },
        group_permission_users: {
          where: {
            is_active: true,
            group_permissions: {
              is_active: true,
              statuses: { code: 'ACTIVE', is_active: true },
            },
          },
          select: {
            group_permissions: {
              select: {
                group_permission_scopes: {
                  where: { is_active: true },
                  select: { department_id: true },
                },
              },
            },
          },
        },
      },
    });
    if (!user) throw new ForbiddenException('Active user not found');
    return {
      username: user.username,
      isAdmin: ['ADMIN', 'SUPER_ADMIN'].includes(
        user.user_types.code.toUpperCase(),
      ),
      departmentIds: [
        ...new Set(
          user.group_permission_users.flatMap((membership) =>
            membership.group_permissions.group_permission_scopes.map(
              (scope) => scope.department_id,
            ),
          ),
        ),
      ],
    };
  }
}
