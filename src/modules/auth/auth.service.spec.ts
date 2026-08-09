import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { nowLocal } from '../../common/time.util';
import { PrismaService } from '../../database/prisma.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  let service: AuthService;

  const prisma = {
    user: { findFirst: jest.fn(), update: jest.fn().mockResolvedValue({}) },
    user_sessions: {
      create: jest.fn().mockResolvedValue({}),
      findFirst: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({}),
    },
    user_auth_logs: { create: jest.fn().mockResolvedValue({}) },
    statuses: { findFirst: jest.fn().mockResolvedValue(null) },
  };
  const jwt = { signAsync: jest.fn().mockResolvedValue('token') };
  // track() ต้องเรียก action() จริงแล้วคืนผลลัพธ์ (จำลองพฤติกรรมจริง)
  const auditLog = {
    record: jest.fn().mockResolvedValue(undefined),
    track: jest.fn((_input, action: () => Promise<unknown>) => action()),
  };
  const config = {
    get: (key: string) => {
      const values: Record<string, unknown> = {
        'auth.lockout': { maxAttempts: 5, durationSec: 900 },
        'auth.idleTimeoutSec': 1800,
        'auth.rememberMeSec': 2592000,
        'auth.logStatusCode': 'ACTIVE',
        'jwt.secret': 'test-secret',
        'jwt.refreshSecret': 'test-refresh',
        'jwt.accessTtl': '15m',
        'jwt.refreshTtl': '7d',
      };
      return values[key];
    },
  };

  const baseUser = {
    id: 'u1',
    username: 'a.user',
    name: 'A User',
    email: 'a@b.com',
    is_active: true,
    failed_login_attempts: 0,
    locked_until: null as Date | null,
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: JwtService, useValue: jwt },
        { provide: ConfigService, useValue: config },
        { provide: AuditLogService, useValue: auditLog },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('rejects login when the account is locked', async () => {
    prisma.user.findFirst.mockResolvedValueOnce({
      ...baseUser,
      // locked_until เก็บเป็นเวลาไทย (local) → mock ให้อยู่ frame เดียวกับ nowLocal()
      locked_until: new Date(nowLocal().getTime() + 60_000),
    });
    await expect(
      service.login({ identifier: 'a@b.com', password: 'password123' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('registers a failure on bad password', async () => {
    prisma.user.findFirst.mockResolvedValueOnce({
      ...baseUser,
      password: await bcrypt.hash('correct', 4),
    });
    await expect(
      service.login({ identifier: 'a@b.com', password: 'wrong-password' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'u1' },
      data: { failed_login_attempts: 1 },
    });
  });

  it('issues tokens and opens a session on success', async () => {
    prisma.user.findFirst.mockResolvedValueOnce({
      ...baseUser,
      password: await bcrypt.hash('password123', 4),
    });
    const result = await service.login({
      identifier: 'a@b.com',
      password: 'password123',
    });
    expect(result.data).toHaveProperty('accessToken');
    expect(result.data).toHaveProperty('refreshToken');
    expect(prisma.user_sessions.create).toHaveBeenCalled();
  });
});
