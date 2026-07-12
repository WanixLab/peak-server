import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../database/prisma.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { UserService } from './user.service';

describe('UserService', () => {
  let service: UserService;

  const prisma = {
    user: { findMany: jest.fn(), findFirst: jest.fn() },
  };
  const auditLog = {
    record: jest.fn().mockResolvedValue(undefined),
    track: jest.fn((_input, action: () => Promise<unknown>) => action()),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UserService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuditLogService, useValue: auditLog },
      ],
    }).compile();

    service = module.get<UserService>(UserService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('findAll returns users', async () => {
    prisma.user.findMany.mockResolvedValueOnce([{ id: '1', name: 'A' }]);
    const res = await service.findAll();
    expect(res.success).toBe(true);
    expect(res.data).toHaveLength(1);
  });

  it('findOne throws NotFound (→ HTTP 404) when missing', async () => {
    prisma.user.findFirst.mockResolvedValueOnce(null);
    await expect(service.findOne('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
