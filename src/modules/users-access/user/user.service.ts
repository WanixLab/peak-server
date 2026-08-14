import { Injectable, NotFoundException } from '@nestjs/common';
import { nowLocal } from '../../../common/time.util';
import { AUDIT_ACTOR_TYPE, AUDIT_EVENT } from '../../../constants';
import { PrismaService } from '../../../database/prisma.service';
import { ServiceResponse } from '../../../response';
import { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import { AuditLogService } from '../../support/audit-log/audit-log.service';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserModel } from './entity/user.model';
import { toUserModel } from './mapper/user.mapper';
import { userSelect } from './select/user.select';

@Injectable()
export class UserService {
  constructor(
    private readonly prisma: PrismaService,
    // inject ได้เลยเพราะ AuditLogModule เป็น @Global
    private readonly auditLog: AuditLogService,
  ) {}

  // เช็คว่ามี user อยู่จริงไหม ถ้าไม่มีโยน 404
  private async ensureExists(id: string): Promise<void> {
    const exists = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!exists) {
      throw new NotFoundException('User not found');
    }
  }

  async findAll(): Promise<ServiceResponse<UserModel[]>> {
    const users = await this.prisma.user.findMany({
      where: { is_active: true },
      orderBy: { created_at: 'desc' },
      select: userSelect,
    });

    return ServiceResponse.ok(
      users.map(toUserModel),
      'Users retrieved successfully',
    );
  }

  async findOne(id: string): Promise<ServiceResponse<UserModel>> {
    const user = await this.prisma.user.findFirst({
      where: { id },
      select: userSelect,
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return ServiceResponse.ok(toUserModel(user), 'User retrieved successfully');
  }

  // actor = user ที่ล็อกอินอยู่ (มาจาก session/JWT) — ใช้ทั้ง updated_by และ audit
  async update(
    id: string,
    dto: UpdateUserDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<UserModel>> {
    // track = บันทึก audit ทั้งสำเร็จ/ล้มเหลว (เช่น ไม่พบ user → status=false)
    const user = await this.auditLog.track(
      {
        ...AUDIT_EVENT.USER_UPDATED,
        entityId: id,
        actor: {
          id: actor.userId,
          name: actor.username,
          type: AUDIT_ACTOR_TYPE.USER,
        },
        changes: Object.entries(dto).map(([field, value]) => ({
          field,
          newValue: value == null ? null : String(value),
        })),
      },
      async () => {
        await this.ensureExists(id);
        return this.prisma.user.update({
          where: { id },
          data: { ...dto, updated_at: nowLocal(), updated_by: actor.username },
          select: userSelect,
        });
      },
    );

    return ServiceResponse.ok(toUserModel(user), 'User updated successfully');
  }

  async remove(
    id: string,
    actor: AuthUser,
  ): Promise<ServiceResponse<UserModel>> {
    const user = await this.auditLog.track(
      {
        ...AUDIT_EVENT.USER_DELETED,
        entityId: id,
        actor: {
          id: actor.userId,
          name: actor.username,
          type: AUDIT_ACTOR_TYPE.USER,
        },
      },
      async () => {
        await this.ensureExists(id);
        return this.prisma.user.update({
          where: { id },
          data: {
            is_active: false,
            updated_at: nowLocal(),
            updated_by: actor.username,
          },
          select: userSelect,
        });
      },
    );

    return ServiceResponse.ok(toUserModel(user), 'User deleted successfully');
  }
}
