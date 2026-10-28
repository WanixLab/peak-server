import { resolveStatusCodes } from '../../../common/resolve-status-codes';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import { nowLocal } from '../../../common/time.util';
import { AUDIT_ACTOR_TYPE, AUDIT_EVENT } from '../../../constants';
import { PrismaService } from '../../../database/prisma.service';
import { ServiceResponse } from '../../../response';
import { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import { AuditLogService } from '../../activity-logs/audit-log/audit-log.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { RefModel, UserModel } from './entity/user.model';
import { toUserModel } from './mapper/user.mapper';
import { userSelect } from './select/user.select';
import { deactivateStudentOfUser } from '../../academic-data/student/student-cascade';

const BCRYPT_SALT_ROUNDS = 10;

@Injectable()
export class UserService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  private async ensureExists(id: string): Promise<void> {
    const exists = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!exists) throw new NotFoundException('User not found');
  }

  private async ensureUnique(
    username?: string,
    email?: string,
    excludeId?: string,
  ): Promise<void> {
    if (username) {
      const existing = await this.prisma.user.findFirst({
        where: {
          username,
          is_active: true,
          ...(excludeId ? { id: { not: excludeId } } : {}),
        },
        select: { id: true },
      });
      if (existing) throw new ConflictException('Username already exists');
    }

    if (email) {
      const existing = await this.prisma.user.findFirst({
        where: {
          email,
          is_active: true,
          ...(excludeId ? { id: { not: excludeId } } : {}),
        },
        select: { id: true },
      });
      if (existing) throw new ConflictException('Email already exists');
    }
  }

  private async ensureReferences(
    statusId?: string,
    userTypeId?: string,
  ): Promise<void> {
    if (statusId) {
      const status = await this.prisma.statuses.findFirst({
        where: { id: statusId, is_active: true },
        select: { id: true },
      });
      if (!status) throw new BadRequestException('Invalid status_id');
    }

    if (userTypeId) {
      const userType = await this.prisma.user_types.findFirst({
        where: { id: userTypeId, is_active: true },
        select: { id: true },
      });
      if (!userType) throw new BadRequestException('Invalid user_type_id');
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

  async findTypes(): Promise<ServiceResponse<RefModel[]>> {
    const userTypes = await this.prisma.user_types.findMany({
      where: { is_active: true },
      select: { id: true, code: true, name: true },
      orderBy: { name: 'asc' },
    });
    return ServiceResponse.ok(userTypes, 'User types retrieved successfully');
  }

  async findOne(id: string): Promise<ServiceResponse<UserModel>> {
    const user = await this.prisma.user.findFirst({
      where: { id, is_active: true },
      select: userSelect,
    });
    if (!user) throw new NotFoundException('User not found');
    return ServiceResponse.ok(toUserModel(user), 'User retrieved successfully');
  }

  async create(
    input: CreateUserDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<UserModel>> {
    const dto = await resolveStatusCodes(this.prisma, input);
    const { password, ...safeChanges } = dto;
    const user = await this.auditLog.track(
      {
        ...AUDIT_EVENT.USER_CREATED,
        description: `username=${dto.username}, email=${dto.email}`,
        actor: {
          id: actor.userId,
          name: actor.username,
          type: AUDIT_ACTOR_TYPE.USER,
        },
        changes: Object.entries(safeChanges).map(([field, value]) => ({
          field,
          newValue: value == null ? null : String(value),
        })),
      },
      async () => {
        await this.ensureUnique(dto.username, dto.email);
        await this.ensureReferences(dto.status_id, dto.user_type_id);
        return this.prisma.user.create({
          data: {
            username: dto.username,
            name: dto.name,
            email: dto.email,
            password: await bcrypt.hash(password, BCRYPT_SALT_ROUNDS),
            status_id: dto.status_id,
            user_type_id: dto.user_type_id,
            profile_url: dto.profile_url || null,
            must_change_password: dto.must_change_password ?? true,
            is_active: dto.is_active ?? true,
            created_by: actor.username,
            created_at: nowLocal(),
          },
          select: userSelect,
        });
      },
    );

    return ServiceResponse.created(
      toUserModel(user),
      'User created successfully',
    );
  }

  async update(
    id: string,
    input: UpdateUserDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<UserModel>> {
    const dto = await resolveStatusCodes(this.prisma, input);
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
        await this.ensureUnique(dto.username, dto.email, id);
        await this.ensureReferences(dto.status_id, dto.user_type_id);
        return this.prisma.user.update({
          where: { id },
          data: {
            ...dto,
            ...(dto.profile_url !== undefined
              ? { profile_url: dto.profile_url || null }
              : {}),
            updated_at: nowLocal(),
            updated_by: actor.username,
          },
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
        // ลบบัญชีแล้วนักศึกษาที่ผูกอยู่ (และสมาชิกกลุ่ม) ต้องหายจากหน้านักศึกษา/กลุ่มด้วย
        return this.prisma.$transaction(async (tx) => {
          const audit = { updated_at: nowLocal(), updated_by: actor.username };
          await deactivateStudentOfUser(tx, id, audit);
          return tx.user.update({
            where: { id },
            data: { is_active: false, ...audit },
            select: userSelect,
          });
        });
      },
    );

    return ServiceResponse.ok(toUserModel(user), 'User deleted successfully');
  }

  async resetPassword(
    id: string,
    actor: AuthUser,
  ): Promise<ServiceResponse<{ temporary_password: string }>> {
    const temporaryPassword = `${randomBytes(9).toString('base64url')}Aa1!`;

    await this.auditLog.track(
      {
        ...AUDIT_EVENT.USER_UPDATED,
        entityId: id,
        description: 'Reset user password',
        actor: {
          id: actor.userId,
          name: actor.username,
          type: AUDIT_ACTOR_TYPE.USER,
        },
        changes: [{ field: 'password', newValue: '[RESET]' }],
      },
      async () => {
        await this.ensureExists(id);
        await this.prisma.user.update({
          where: { id },
          data: {
            password: await bcrypt.hash(temporaryPassword, BCRYPT_SALT_ROUNDS),
            password_changed_at: nowLocal(),
            must_change_password: true,
            failed_login_attempts: 0,
            updated_at: nowLocal(),
            updated_by: actor.username,
          },
        });
        await this.prisma.user_sessions.updateMany({
          where: { user_id: id, revoked_at: null },
          data: { revoked_at: nowLocal(), revoked_reason: 'LOGOUT' },
        });
        return true;
      },
    );

    return ServiceResponse.ok(
      { temporary_password: temporaryPassword },
      'Password reset successfully',
    );
  }
}
