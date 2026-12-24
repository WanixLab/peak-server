import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes, randomUUID } from 'crypto';
import {
  AUDIT_ACTOR_TYPE,
  AUDIT_EVENT,
  AUTH_ACTION,
  AUTH_FAIL_REASON,
  SESSION_REVOKE_REASON,
  type AuthAction,
  type AuthFailReason,
  type SessionRevokeReason,
} from '../../../constants';
import {
  localAfterSeconds,
  nowLocal,
  toLocalTime,
} from '../../../common/time.util';
import { PrismaService } from '../../../database/prisma.service';
import { ServiceResponse } from '../../../response';
import { AuditLogService } from '../../activity-logs/audit-log/audit-log.service';
import {
  auditErrorMessage,
  auditResultOf,
  markAudited,
} from '../../activity-logs/audit-log/utils/audit-result.util';
import type { AuthUser } from './decorators/current-user.decorator';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LockAccountDto } from './dto/lock-account.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { LockoutConfig, RequestMeta } from './interfaces/auth.interface';
import { NotificationService } from '../../notification/notification.service';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { auditChanges } from '../../activity-logs/audit-log/utils/audit-diff.util';
import { resolveAppEnv } from '../../../config/app-settings';

// จำนวนรอบ salt ของ bcrypt (มาตรฐาน 10)
const BCRYPT_SALT_ROUNDS = 10;

// อายุลิงก์ลืมรหัสผ่าน
const RESET_TOKEN_TTL_MIN = 30;
const hashResetToken = (token: string) =>
  createHash('sha256').update(token).digest('hex');

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly lockout: LockoutConfig;
  private readonly idleTimeoutSec: number;
  private readonly rememberMeSec: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly auditLog: AuditLogService,
    private readonly notification: NotificationService,
  ) {
    this.lockout = this.config.get<LockoutConfig>('auth.lockout')!;
    this.idleTimeoutSec = this.config.get<number>('auth.idleTimeoutSec')!;
    this.rememberMeSec = this.config.get<number>('auth.rememberMeSec')!;
  }

  private async registerFailure(
    userId: string,
    currentAttempts: number,
  ): Promise<void> {
    const attempts = currentAttempts + 1;
    if (attempts >= this.lockout.maxAttempts) {
      await this.prisma.user.update({
        where: { id: userId },
        data: {
          failed_login_attempts: 0,
          locked_until: localAfterSeconds(this.lockout.durationSec),
        },
      });
    } else {
      await this.prisma.user.update({
        where: { id: userId },
        data: { failed_login_attempts: attempts },
      });
    }
  }

  // --- Sessions (user_sessions) --------------------------------------------
  private async createSession(
    sessionId: string,
    userId: string,
    refreshToken: string,
    meta: RequestMeta,
    expiresSec: number,
  ): Promise<void> {
    await this.prisma.user_sessions.create({
      data: {
        id: sessionId,
        user_id: userId,
        refresh_token: refreshToken,
        issued_at: nowLocal(),
        // Session window: idleTimeoutSec (ปกติ) หรือ rememberMeSec (remember me).
        expires_at: localAfterSeconds(expiresSec),
        ip_address: meta.ip,
        user_agent: meta.userAgent,
      },
    });
  }

  // ยกเลิก session ที่ยัง active ทั้งหมดของ user (ใช้ตอน login ใหม่ / logout)
  private async revokeUserSessions(
    userId: string,
    reason: SessionRevokeReason,
  ): Promise<void> {
    await this.prisma.user_sessions.updateMany({
      where: { user_id: userId, revoked_at: null },
      data: { revoked_at: nowLocal(), revoked_reason: reason },
    });
  }

  // --- Login ----------------------------------------------------------------
  async login(dto: LoginDto, meta: RequestMeta = {}) {
    // identifier = username หรือ email (ทั้งคู่ไม่ unique ใน schema → findFirst).
    // username / email ห้ามซ้ำเฉพาะกับบัญชีที่ยัง active — บัญชีที่ถูกลบ (is_active = false) ใช้ชื่อเดียวกับบัญชีใหม่ได้
    // จึงเลือกบัญชีที่ยัง active ก่อน แล้วค่อยเป็นบัญชีล่าสุด ไม่งั้นบัญชีใหม่จะเข้าสู่ระบบไม่ได้เพราะไปเจอบัญชีเก่าที่ถูกลบ
    const user = await this.prisma.user.findFirst({
      where: {
        OR: [{ email: dto.identifier }, { username: dto.identifier }],
      },
      orderBy: [{ is_active: 'desc' }, { created_at: 'desc' }],
      include: {
        statuses: { select: { code: true } },
      },
    });

    if (!user) {
      await this.logAuth(AUTH_ACTION.LOGIN_FAILED, {
        failReason: AUTH_FAIL_REASON.USER_NOT_FOUND,
        meta,
      });
      throw new UnauthorizedException('Invalid credentials');
    }

    if (!user.is_active || user.statuses.code?.toUpperCase() !== 'ACTIVE') {
      await this.logAuth(AUTH_ACTION.LOGIN_FAILED, {
        userId: user.id,
        failReason: AUTH_FAIL_REASON.INACTIVE,
        meta,
      });
      throw new ForbiddenException('Account is inactive');
    }

    // Account lockout (FR #1) — authoritative in the DB.
    // ใช้ nowLocal() เทียบ เพราะ locked_until เก็บเป็นเวลาไทย (shifted)
    if (user.locked_until && user.locked_until > nowLocal()) {
      const remaining = Math.ceil(
        (user.locked_until.getTime() - nowLocal().getTime()) / 1000,
      );
      throw new ForbiddenException(
        `Account locked. Try again in ${remaining} second(s).`,
      );
    }

    const passwordOk = await this.comparePassword(dto.password, user.password);
    if (!passwordOk) {
      await this.registerFailure(user.id, user.failed_login_attempts);
      await this.logAuth(AUTH_ACTION.LOGIN_FAILED, {
        userId: user.id,
        failReason: AUTH_FAIL_REASON.BAD_PASSWORD,
        meta,
      });
      throw new UnauthorizedException('Invalid credentials');
    }

    return this.completeLogin(user, dto.rememberMe ?? false, meta);
  }

  // ออก session + token หลังยืนยันตัวตนแล้ว (ใช้ร่วมกับ login ปกติและ dev login)
  private async completeLogin(
    user: {
      id: string;
      username: string;
      name: string;
      email: string;
      profile_url: string | null;
      must_change_password: boolean;
    },
    rememberMe: boolean,
    meta: RequestMeta,
  ) {
    // Success — reset counters and stamp last login.
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        failed_login_attempts: 0,
        locked_until: null,
        last_login_at: nowLocal(),
      },
    });

    // Single session — ยกเลิก session เก่าทั้งหมดของ user นี้ก่อน
    // (login ที่ใหม่ = เตะที่เก่าออก)
    await this.revokeUserSessions(user.id, SESSION_REVOKE_REASON.NEW_LOGIN);

    const sessionSec = rememberMe ? this.rememberMeSec : this.idleTimeoutSec;

    // สร้าง session id เองเพื่อฝังลงในโทเคน (sid) — ใช้เช็คว่า session ยัง active ไหม
    const sessionId = randomUUID();
    const tokens = await this.issueTokens(
      user.id,
      user.email,
      rememberMe,
      sessionId,
    );
    await this.createSession(
      sessionId,
      user.id,
      tokens.refreshToken,
      meta,
      sessionSec,
    );
    await this.logAuth(AUTH_ACTION.LOGIN_SUCCESS, { userId: user.id, meta });
    await this.auditLog.record({
      ...AUDIT_EVENT.LOGIN_SUCCESS,
      entityId: user.id,
      actor: { id: user.id, name: user.username, type: AUDIT_ACTOR_TYPE.USER },
      description: 'เข้าสู่ระบบสำเร็จ',
    });

    // ส่งข้อมูล user กลับไปด้วย เพื่อให้ NextAuth ใช้สร้าง session ได้เลย
    return ServiceResponse.ok(
      {
        user: {
          id: user.id,
          username: user.username,
          name: user.name,
          email: user.email,
          profile_url: user.profile_url,
          must_change_password: user.must_change_password,
        },
        ...tokens,
        expiresIn: sessionSec,
      },
      'Login successful',
    );
  }

  // --- Dev-only login (every APP_ENV except production) ----------------------
  // Gate on APP_ENV, not NODE_ENV: every built image runs with NODE_ENV=production.
  private assertDevMode(): void {
    // dev login มีเฉพาะ local กับ dev เท่านั้น (uat และ production ได้ 404)
    if (!['local', 'dev'].includes(resolveAppEnv()))
      throw new NotFoundException();
  }

  async devListUsers() {
    this.assertDevMode();
    const users = await this.prisma.user.findMany({
      where: { is_active: true },
      select: {
        id: true,
        username: true,
        name: true,
        email: true,
        profile_url: true,
        statuses: { select: { code: true } },
      },
      orderBy: { username: 'asc' },
    });
    return ServiceResponse.ok(
      users.map(({ statuses, ...u }) => ({ ...u, status: statuses.code })),
      'Dev users',
    );
  }

  async devLogin(userId: string, meta: RequestMeta = {}) {
    this.assertDevMode();
    const user = await this.prisma.user.findFirst({
      where: { id: userId, is_active: true },
    });
    if (!user) throw new NotFoundException('User not found');
    return this.completeLogin(user, true, meta);
  }

  async refresh(refreshToken: string, meta: RequestMeta = {}) {
    let payload: { sub: string; email: string; remember?: boolean };
    try {
      payload = await this.jwt.verifyAsync(refreshToken, {
        secret: this.config.get<string>('jwt.refreshSecret'),
      });
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const session = await this.prisma.user_sessions.findFirst({
      where: {
        user_id: payload.sub,
        refresh_token: refreshToken,
        revoked_at: null,
      },
    });
    if (!session || session.expires_at < nowLocal()) {
      throw new UnauthorizedException('Session expired');
    }

    // remember me ถูกฝังไว้ใน token payload → คงสถานะไว้ตอน rotate
    const rememberMe = payload.remember ?? false;
    const sessionSec = rememberMe ? this.rememberMeSec : this.idleTimeoutSec;

    const tokens = await this.issueTokens(
      payload.sub,
      payload.email,
      rememberMe,
      session.id,
    );
    // Rotate the refresh token, slide the window, record latest origin.
    await this.prisma.user_sessions.update({
      where: { id: session.id },
      data: {
        refresh_token: tokens.refreshToken,
        expires_at: localAfterSeconds(sessionSec),
        ip_address: meta.ip,
        user_agent: meta.userAgent,
      },
    });
    return ServiceResponse.ok(tokens, 'Token refreshed successfully');
  }

  async logout(userId: string, username?: string): Promise<void> {
    await this.revokeUserSessions(userId, SESSION_REVOKE_REASON.LOGOUT);
    await this.auditLog.record({
      ...AUDIT_EVENT.LOGOUT,
      entityId: userId,
      actor: { id: userId, name: username, type: AUDIT_ACTOR_TYPE.USER },
      description: 'ออกจากระบบสำเร็จ',
    });
  }

  // --- Current session ------------------------------------------------------

  /**
   * ข้อมูล session ที่กำลังใช้งานอยู่ (ของโทเคนที่แนบมา)
   *
   * ฝั่ง frontend เรียกหลัง login / ตอนเปิดแอป เพื่อยืนยันว่า session ยังใช้ได้
   * และเอาข้อมูล user ล่าสุดมาแสดง — ที่สำคัญคือเห็นเป็น request แยกใน
   * DevTools → Network ตรวจสอบ response ได้ง่าย
   */
  async getSession(userId: string, sessionId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId },
      select: {
        id: true,
        username: true,
        name: true,
        email: true,
        profile_url: true,
        must_change_password: true,
        last_login_at: true,
        user_types: {
          select: { id: true, code: true, name: true },
        },
      },
    });
    if (!user) throw new UnauthorizedException('User no longer exists');

    const session = await this.prisma.user_sessions.findFirst({
      where: { id: sessionId, revoked_at: null },
      select: {
        id: true,
        issued_at: true,
        expires_at: true,
        ip_address: true,
        user_agent: true,
      },
    });
    if (!session || session.expires_at < nowLocal()) {
      throw new UnauthorizedException('Session revoked or signed in elsewhere');
    }

    return ServiceResponse.ok(
      {
        user: {
          id: user.id,
          username: user.username,
          name: user.name,
          email: user.email,
          profile_url: user.profile_url,
          must_change_password: user.must_change_password,
          userType: user.user_types,
          // เก็บด้วย nowLocal() อยู่แล้ว (เวลาไทย) — ส่งกลับตรง ๆ ไม่ต้อง shift ซ้ำ
          lastLoginAt: user.last_login_at,
        },
        session: {
          id: session.id,
          issuedAt: session.issued_at,
          expiresAt: session.expires_at,
          // วินาทีที่เหลือก่อน session หมดอายุ
          expiresInSec: Math.max(
            0,
            Math.floor(
              (session.expires_at.getTime() - nowLocal().getTime()) / 1000,
            ),
          ),
          ipAddress: session.ip_address,
          userAgent: session.user_agent,
        },
      },
      'Session loaded',
    );
  }

  async updateProfile(userId: string, dto: UpdateProfileDto) {
    const current = await this.prisma.user.findFirst({
      where: { id: userId, is_active: true },
      select: { id: true, username: true },
    });
    if (!current) throw new UnauthorizedException('User not found');

    const name = dto.name?.trim();
    const email = dto.email?.trim();
    const profileUrl = dto.profile_url?.trim();

    if (dto.name !== undefined && !name) {
      throw new BadRequestException('Name is required');
    }

    if (email) {
      const duplicate = await this.prisma.user.findFirst({
        where: {
          email,
          is_active: true,
          id: { not: userId },
        },
        select: { id: true },
      });
      if (duplicate) throw new ConflictException('Email already exists');
    }

    const before = await this.prisma.user.findUnique({ where: { id: userId } });
    const updated = await this.auditLog.track(
      {
        ...AUDIT_EVENT.USER_UPDATED,
        entityId: userId,
        description: 'User updated their own profile',
        actor: {
          id: userId,
          name: current.username,
          type: AUDIT_ACTOR_TYPE.USER,
        },
        changes: auditChanges(before, {
          name,
          email,
          profile_url:
            dto.profile_url === undefined ? undefined : profileUrl || null,
        }),
      },
      () =>
        this.prisma.user.update({
          where: { id: userId },
          data: {
            ...(name !== undefined ? { name } : {}),
            ...(email !== undefined ? { email } : {}),
            ...(dto.profile_url !== undefined
              ? { profile_url: profileUrl || null }
              : {}),
            updated_by: current.username,
            updated_at: nowLocal(),
          },
          select: {
            id: true,
            username: true,
            name: true,
            email: true,
            profile_url: true,
            user_types: {
              select: { id: true, code: true, name: true },
            },
          },
        }),
    );

    return ServiceResponse.ok(
      {
        id: updated.id,
        username: updated.username,
        name: updated.name,
        email: updated.email,
        profile_url: updated.profile_url,
        userType: updated.user_types,
      },
      'Profile updated successfully',
    );
  }

  // --- Lock / Unlock account (admin) ----------------------------------------

  /**
   * ล็อกบัญชีตาม id — ระบุเวลาได้ (until / minutes) ถ้าไม่ระบุใช้ค่า default
   * ล็อกอยู่ = login ไม่ได้จนกว่าจะถึง locked_until
   */
  async lockAccount(userId: string, dto: LockAccountDto) {
    await this.ensureUserExists(userId);

    let lockedUntil: Date;
    if (dto.until) {
      // client ส่ง ISO (มี tz) → แปลงเป็นเวลาไทยก่อนเก็บ
      lockedUntil = toLocalTime(new Date(dto.until));
    } else if (dto.minutes) {
      lockedUntil = new Date(nowLocal().getTime() + dto.minutes * 60_000);
    } else {
      // default = AUTH_LOCKOUT_DURATION_SEC จาก config
      lockedUntil = localAfterSeconds(this.lockout.durationSec);
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: { locked_until: lockedUntil },
    });
    await this.logAuth(AUTH_ACTION.ACCOUNT_LOCKED, { userId, meta: {} });

    return ServiceResponse.ok(
      { userId, lockedUntil },
      'Account locked successfully',
    );
  }

  /**
   * ปลดล็อกบัญชีตาม id — ล้าง locked_until และรีเซ็ตตัวนับใส่รหัสผิด
   */
  async unlockAccount(userId: string) {
    await this.ensureUserExists(userId);

    await this.prisma.user.update({
      where: { id: userId },
      data: { locked_until: null, failed_login_attempts: 0 },
    });
    await this.logAuth(AUTH_ACTION.ACCOUNT_UNLOCKED, { userId, meta: {} });

    return ServiceResponse.ok(
      { userId, lockedUntil: null },
      'Account unlocked successfully',
    );
  }

  private async ensureUserExists(userId: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }
  }

  // --- Register (สร้าง user) → บันทึกลง audit_log (ไม่ใช่ auth_log) -----------
  // actor optional:
  //  - มี session (admin) → actor = admin (id/name/type ครบทั้งสำเร็จ/ล้มเหลว)
  //  - ไม่มี session (public/test) → actor = user ที่ถูกสร้าง (มี id เฉพาะตอนสำเร็จ)
  async register(dto: RegisterDto, actor?: AuthUser) {
    const base = {
      ...AUDIT_EVENT.USER_CREATED,
      description: `username=${dto.username}, email=${dto.email}`,
      actor: actor
        ? {
            id: actor.userId,
            name: actor.username,
            type: AUDIT_ACTOR_TYPE.USER,
          }
        : { name: dto.username, type: AUDIT_ACTOR_TYPE.USER },
    };
    try {
      // เช็ค username/email ห้ามซ้ำกับ user ที่ยัง active อยู่ (is_active = true)
      const existing = await this.prisma.user.findFirst({
        where: {
          is_active: true,
          OR: [{ username: dto.username }, { email: dto.email }],
        },
        select: { username: true, email: true },
      });
      if (existing) {
        if (existing.username === dto.username) {
          throw new ConflictException('Username already exists');
        }
        throw new ConflictException('Email already exists');
      }

      const user = await this.prisma.user.create({
        data: {
          username: dto.username,
          email: dto.email,
          name: dto.name,
          password: await this.hashPassword(dto.password),
          status_id: dto.status_id,
          user_type_id: dto.user_type_id,
          created_by: actor?.username ?? dto.username,
          created_at: nowLocal(),
        },
        select: { id: true, username: true, name: true, email: true },
      });

      await this.auditLog.record({
        ...base,
        status: true,
        entityId: user.id,
        // public: เติม id ของ user ที่เพิ่งสร้างให้ actor
        actor: base.actor.id ? base.actor : { ...base.actor, id: user.id },
      });
      return ServiceResponse.created(user, 'User registered successfully');
    } catch (error) {
      await this.auditLog.record({
        ...base,
        result: auditResultOf(error),
        description: `${base.description} — error: ${auditErrorMessage(error)}`,
      });
      markAudited(error);
      throw error;
    }
  }

  // --- Change password (เปลี่ยนรหัสผ่าน) ------------------------------------
  async changePassword(userId: string, dto: ChangePasswordDto): Promise<void> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, is_active: true },
      select: { username: true, password: true },
    });
    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    // ยืนยันด้วยรหัสผ่านปัจจุบันก่อน
    const ok = await this.comparePassword(dto.currentPassword, user.password);
    if (!ok) {
      throw new UnauthorizedException('Current password is incorrect');
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: {
        password: await this.hashPassword(dto.newPassword),
        password_changed_at: nowLocal(),
        must_change_password: false,
        updated_by: user.username,
        updated_at: nowLocal(),
      },
    });
  }

  // --- Forgot password -----------------------------------------------------
  // ตอบสำเร็จเสมอ ไม่บอกว่ามีบัญชีหรือไม่ (กันการเดาอีเมล)
  async requestPasswordReset(dto: ForgotPasswordDto): Promise<void> {
    const identifier = dto.identifier.trim();
    const user = await this.prisma.user.findFirst({
      where: {
        is_active: true,
        OR: [
          { email: { equals: identifier, mode: 'insensitive' } },
          { username: identifier },
        ],
      },
      select: { id: true, name: true, email: true },
    });
    if (!user?.email) return;

    const token = randomBytes(32).toString('hex');
    await this.prisma.$transaction([
      // ลิงก์เก่าที่ยังไม่ใช้ถือว่าใช้ไม่ได้แล้ว
      this.prisma.password_reset_tokens.updateMany({
        where: { user_id: user.id, used_at: null },
        data: { used_at: nowLocal() },
      }),
      this.prisma.password_reset_tokens.create({
        data: {
          user_id: user.id,
          token_hash: hashResetToken(token),
          expires_at: localAfterSeconds(RESET_TOKEN_TTL_MIN * 60),
          created_at: nowLocal(),
        },
      }),
    ]);

    try {
      const sent = await this.notification.sendDirectMail({
        to: user.email,
        subject: 'ตั้งรหัสผ่านใหม่',
        template: 'password-reset',
        data: { name: user.name, expiresIn: `${RESET_TOKEN_TTL_MIN} นาที` },
        link: `/reset-password?token=${token}`,
      });
      if (!sent)
        this.logger.warn('SMTP is not set; password reset email skipped');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Password reset email failed: ${message}`);
    }
  }

  async resetPassword(dto: ResetPasswordDto): Promise<void> {
    const row = await this.prisma.password_reset_tokens.findUnique({
      where: { token_hash: hashResetToken(dto.token) },
      select: {
        id: true,
        used_at: true,
        expires_at: true,
        users: { select: { id: true, username: true, is_active: true } },
      },
    });
    if (
      !row ||
      row.used_at ||
      row.expires_at <= nowLocal() ||
      !row.users.is_active
    ) {
      throw new BadRequestException('Reset link is invalid or has expired');
    }

    const userId = row.users.id;
    await this.prisma.$transaction([
      this.prisma.password_reset_tokens.update({
        where: { id: row.id },
        data: { used_at: nowLocal() },
      }),
      this.prisma.user.update({
        where: { id: userId },
        data: {
          password: await this.hashPassword(dto.newPassword),
          password_changed_at: nowLocal(),
          must_change_password: false,
          failed_login_attempts: 0,
          locked_until: null,
          updated_by: row.users.username,
          updated_at: nowLocal(),
        },
      }),
    ]);
    await this.revokeUserSessions(userId, SESSION_REVOKE_REASON.PASSWORD_RESET);
  }

  // --- Verify password (ยืนยันรหัสผ่านก่อนทำ action สำคัญ) -------------------
  // ใช้เวลาต้องให้ผู้ใช้กรอกรหัสผ่านซ้ำเพื่อยืนยันการกระทำ เช่น ลบข้อมูลสำคัญ
  // คืน { valid: true } ถ้าถูก; ถ้าผิดจะโยน 401 (ให้ caller เอาไปตรวจก่อนทำต่อ)
  async verifyPassword(
    userId: string,
    password: string,
  ): Promise<ServiceResponse<{ valid: true }>> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, is_active: true },
      select: { password: true },
    });
    if (!user) {
      throw new UnauthorizedException('User not found');
    }
    const ok = await this.comparePassword(password, user.password);
    if (!ok) {
      throw new UnauthorizedException('Invalid password');
    }
    return ServiceResponse.ok(
      { valid: true },
      'Password verified successfully',
    );
  }

  // --- Password helpers (จุดเดียวสำหรับ hash/compare) -----------------------
  private hashPassword(plain: string): Promise<string> {
    return bcrypt.hash(plain, BCRYPT_SALT_ROUNDS);
  }

  private comparePassword(plain: string, hash: string): Promise<boolean> {
    return bcrypt.compare(plain, hash);
  }

  private async issueTokens(
    userId: string,
    email: string,
    rememberMe: boolean,
    sessionId: string,
  ) {
    // access token อายุสั้นเสมอ; refresh token อายุตาม remember me
    // sid = session id → ใช้เช็ค single-session ตอน validate
    const refreshExpiresSec = rememberMe
      ? this.rememberMeSec
      : this.idleTimeoutSec;

    const [accessToken, refreshToken] = await Promise.all([
      this.jwt.signAsync(
        { sub: userId, email, sid: sessionId },
        {
          secret: this.config.get<string>('jwt.secret'),
          expiresIn: this.config.get<string>(
            'jwt.accessTtl',
          ) as unknown as number,
        },
      ),
      this.jwt.signAsync(
        { sub: userId, email, remember: rememberMe, sid: sessionId },
        {
          secret: this.config.get<string>('jwt.refreshSecret'),
          expiresIn: refreshExpiresSec,
        },
      ),
    ]);
    return { accessToken, refreshToken };
  }

  // --- Audit log (user_auth_logs) ------------------------------------------
  // Best-effort: status_id is a required FK to `statuses`. If that lookup table
  // is not seeded yet, we skip logging rather than fail the request.
  private async logAuth(
    action: AuthAction,
    opts: { userId?: string; failReason?: AuthFailReason; meta: RequestMeta },
  ): Promise<void> {
    try {
      const statusCode =
        this.config.get<string>('auth.logStatusCode') ?? 'ACTIVE';
      const status = await this.prisma.statuses.findFirst({
        where: { code: statusCode },
      });
      if (!status) return;
      await this.prisma.user_auth_logs.create({
        data: {
          status_id: status.id,
          user_id: opts.userId ?? null,
          action,
          fail_reason: opts.failReason,
          ip_address: opts.meta.ip,
          user_agent: opts.meta.userAgent,
          created_at: nowLocal(),
        },
      });
    } catch {
      // audit logging must never block authentication
    }
  }
}
