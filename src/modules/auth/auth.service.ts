import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../../database/prisma.service';
import { LoginDto } from './dto/login.dto';

interface RequestMeta {
  ip?: string;
  userAgent?: string;
}

interface LockoutConfig {
  maxAttempts: number;
  durationSec: number;
}

@Injectable()
export class AuthService {
  private readonly lockout: LockoutConfig;
  private readonly idleTimeoutSec: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {
    this.lockout = this.config.get<LockoutConfig>('auth.lockout')!;
    this.idleTimeoutSec = this.config.get<number>('auth.idleTimeoutSec')!;
  }

  // --- Login ----------------------------------------------------------------
  async login(dto: LoginDto, meta: RequestMeta = {}) {
    // email is not unique in the schema → findFirst.
    const user = await this.prisma.user.findFirst({
      where: { email: dto.email },
    });

    if (!user || !user.is_active) {
      await this.logAuth('LOGIN_FAILED', {
        userId: user?.id,
        failReason: user ? 'INACTIVE' : 'USER_NOT_FOUND',
        meta,
      });
      throw new UnauthorizedException('Invalid credentials');
    }

    // Account lockout (FR #1) — authoritative in the DB.
    if (user.locked_until && user.locked_until > new Date()) {
      const remaining = Math.ceil(
        (user.locked_until.getTime() - Date.now()) / 1000,
      );
      throw new ForbiddenException(
        `Account locked. Try again in ${remaining} second(s).`,
      );
    }

    const passwordOk = await bcrypt.compare(dto.password, user.password);
    if (!passwordOk) {
      await this.registerFailure(user.id, user.failed_login_attempts);
      await this.logAuth('LOGIN_FAILED', {
        userId: user.id,
        failReason: 'BAD_PASSWORD',
        meta,
      });
      throw new UnauthorizedException('Invalid credentials');
    }

    // Success — reset counters and stamp last login.
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        failed_login_attempts: 0,
        locked_until: null,
        last_login_at: new Date(),
      },
    });

    const tokens = await this.issueTokens(user.id, user.email);
    await this.createSession(user.id, tokens.refreshToken, meta);
    await this.logAuth('LOGIN_SUCCESS', { userId: user.id, meta });

    return tokens;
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
          locked_until: new Date(Date.now() + this.lockout.durationSec * 1000),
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
    userId: string,
    refreshToken: string,
    meta: RequestMeta,
  ): Promise<void> {
    await this.prisma.user_sessions.create({
      data: {
        user_id: userId,
        refresh_token: refreshToken,
        // Idle-timeout window; slid forward on each refresh.
        expires_at: new Date(Date.now() + this.idleTimeoutSec * 1000),
        ip_address: meta.ip,
        user_agent: meta.userAgent,
      },
    });
  }

  async refresh(refreshToken: string, meta: RequestMeta = {}) {
    let payload: { sub: string; email: string };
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
    if (!session || session.expires_at < new Date()) {
      throw new UnauthorizedException('Session expired');
    }

    const tokens = await this.issueTokens(payload.sub, payload.email);
    // Rotate the refresh token, slide the idle window, record latest origin.
    await this.prisma.user_sessions.update({
      where: { id: session.id },
      data: {
        refresh_token: tokens.refreshToken,
        expires_at: new Date(Date.now() + this.idleTimeoutSec * 1000),
        ip_address: meta.ip,
        user_agent: meta.userAgent,
      },
    });
    return tokens;
  }

  async logout(userId: string): Promise<void> {
    await this.prisma.user_sessions.updateMany({
      where: { user_id: userId, revoked_at: null },
      data: { revoked_at: new Date(), revoked_reason: 'LOGOUT' },
    });
  }

  private async issueTokens(userId: string, email: string) {
    const payload = { sub: userId, email };
    const [accessToken, refreshToken] = await Promise.all([
      this.jwt.signAsync(payload, {
        secret: this.config.get<string>('jwt.secret'),
        expiresIn: this.config.get<string>(
          'jwt.accessTtl',
        ) as unknown as number,
      }),
      this.jwt.signAsync(payload, {
        secret: this.config.get<string>('jwt.refreshSecret'),
        expiresIn: this.config.get<string>(
          'jwt.refreshTtl',
        ) as unknown as number,
      }),
    ]);
    return { accessToken, refreshToken };
  }

  // --- Audit log (user_auth_logs) ------------------------------------------
  // Best-effort: status_id is a required FK to `statuses`. If that lookup table
  // is not seeded yet, we skip logging rather than fail the request.
  private async logAuth(
    action: string,
    opts: { userId?: string; failReason?: string; meta: RequestMeta },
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
        },
      });
    } catch {
      // audit logging must never block authentication
    }
  }
}
