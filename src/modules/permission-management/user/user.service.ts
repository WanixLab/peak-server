import { Prisma } from '@prisma/client';
import { resolveStatusCodes } from '../../../common/resolve-status-codes';
import {
  ForbiddenException,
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
import { AccessScopeService } from '../../authentication/access/access-scope.service';
import { AuditLogService } from '../../activity-logs/audit-log/audit-log.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserListQueryDto } from './dto/user-list-query.dto';
import { PagedUserModel, RefModel, UserModel } from './entity/user.model';
import { toUserModel } from './mapper/user.mapper';
import { userSelect } from './select/user.select';
import { deactivateStudentOfUser } from '../../academic-data/student/student-cascade';
import { auditChanges } from '../../activity-logs/audit-log/utils/audit-diff.util';

const BCRYPT_SALT_ROUNDS = 10;

@Injectable()
export class UserService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessScopeService,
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

  async findAll(
    query: UserListQueryDto,
  ): Promise<ServiceResponse<PagedUserModel>> {
    const and: Prisma.UserWhereInput[] = [{ is_active: true }];
    if (query.keyword) {
      const contains = {
        contains: query.keyword,
        mode: 'insensitive' as const,
      };
      and.push({
        OR: [{ name: contains }, { email: contains }, { username: contains }],
      });
    }
    if (query.user_type_id) and.push({ user_type_id: query.user_type_id });
    if (query.status_code) {
      // locked_until เก็บเป็นเวลาไทย (shifted) → เทียบกับ nowLocal()
      const now = nowLocal();
      and.push(
        query.status_code === 'SUSPENDED'
          ? { locked_until: { gt: now } }
          : {
              statuses: { code: query.status_code },
              OR: [{ locked_until: null }, { locked_until: { lte: now } }],
            },
      );
    }
    const where: Prisma.UserWhereInput = { AND: and };
    const orderBy = [...userOrderBy(query), { username: 'asc' as const }];
    const skip = query.page * query.page_size;
    const take = query.page_size;
    const pinned = query.pinned_ids ?? [];

    if (!pinned.length) {
      const [users, total_count] = await Promise.all([
        this.prisma.user.findMany({
          where,
          orderBy,
          select: userSelect,
          skip,
          take,
        }),
        this.prisma.user.count({ where }),
      ]);
      return ServiceResponse.ok(
        { items: this.withAccess(users.map(toUserModel)), total_count },
        'Users retrieved successfully',
      );
    }

    // คนใน pinned_ids ขึ้นก่อน แล้วต่อด้วยคนอื่น — แบ่งหน้าข้ามสองชุดนี้
    const pinnedWhere = { AND: [...and, { id: { in: pinned } }] };
    const restWhere = { AND: [...and, { id: { notIn: pinned } }] };
    const [pinnedCount, restCount] = await Promise.all([
      this.prisma.user.count({ where: pinnedWhere }),
      this.prisma.user.count({ where: restWhere }),
    ]);
    const pinnedTake = Math.max(0, Math.min(take, pinnedCount - skip));
    const restTake = take - pinnedTake;
    const [pinnedUsers, restUsers] = await Promise.all([
      pinnedTake
        ? this.prisma.user.findMany({
            where: pinnedWhere,
            orderBy,
            select: userSelect,
            skip,
            take: pinnedTake,
          })
        : [],
      restTake
        ? this.prisma.user.findMany({
            where: restWhere,
            orderBy,
            select: userSelect,
            skip: Math.max(0, skip - pinnedCount),
            take: restTake,
          })
        : [],
    ]);
    const users = [...pinnedUsers, ...restUsers];
    const total_count = pinnedCount + restCount;

    return ServiceResponse.ok(
      {
        items: this.withAccess(users.map(toUserModel)),
        total_count,
      },
      'Users retrieved successfully',
    );
  }

  async findTypes(): Promise<ServiceResponse<RefModel[]>> {
    // ประเภทผู้ใช้ที่ระบบให้เลือก/กรอง = เฉพาะ kind USER
    // (GROUP_ROLE ใช้กับ group_members เท่านั้น, SYSTEM เป็นบัญชีจัดการระบบ)
    const userTypes = await this.prisma.user_types.findMany({
      where: { is_active: true, kind: 'USER' },
      select: { id: true, code: true, name: true, kind: true },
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
    const [model] = this.withAccess([toUserModel(user)]);
    return ServiceResponse.ok(model, 'User retrieved successfully');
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
    const before = await this.prisma.user.findUnique({ where: { id } });
    const user = await this.auditLog.track(
      {
        ...AUDIT_EVENT.USER_UPDATED,
        entityId: id,
        actor: {
          id: actor.userId,
          name: actor.username,
          type: AUDIT_ACTOR_TYPE.USER,
        },
        changes: auditChanges(before, dto),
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
    if (id === actor.userId) {
      throw new ForbiddenException('You cannot delete your own account');
    }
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

  /** can_manage รายแถว — ทุกแถวจัดการได้ (สิทธิ์มาจากเมนูของกลุ่มสิทธิ์) */
  private withAccess<T extends UserModel>(users: T[]): T[] {
    return users.map((u) => ({ ...u, can_manage: true }));
  }
}

/** ลำดับรายการผู้ใช้ตามหัวคอลัมน์ที่กด — ไม่ระบุ = ใหม่สุดก่อน */
function userOrderBy(
  query: UserListQueryDto,
): Prisma.UserOrderByWithRelationInput[] {
  const dir = query.sort_dir;
  switch (query.sort_field) {
    case 'name':
      return [{ name: dir }];
    case 'username':
      return [{ username: dir }];
    case 'user_type':
      return [{ user_types: { name: dir } }];
    case 'status':
      return [{ statuses: { name: dir } }];
    case 'last_login_at':
      return [{ last_login_at: { sort: dir, nulls: 'last' } }];
    default:
      return [{ created_at: query.sort_field ? dir : 'desc' }];
  }
}
