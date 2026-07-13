import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../database/prisma.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { GroupPermissionService } from './group-permission.service';

describe('GroupPermissionService', () => {
  let service: GroupPermissionService;

  const prisma = {
    group_permissions: { findMany: jest.fn(), findFirst: jest.fn() },
    menus: { findMany: jest.fn() },
    user: { findUnique: jest.fn() },
    group_permission_users: { findMany: jest.fn() },
  };
  const auditLog = {
    record: jest.fn().mockResolvedValue(undefined),
    track: jest.fn((_input, action: () => Promise<unknown>) => action()),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GroupPermissionService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuditLogService, useValue: auditLog },
      ],
    }).compile();

    service = module.get<GroupPermissionService>(GroupPermissionService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('findAll returns mapped groups with summary', async () => {
    prisma.group_permissions.findMany.mockResolvedValueOnce([
      {
        id: 'g1',
        code: 'ADMIN',
        name: 'Admin',
        description: null,
        is_system: false,
        is_active: true,
        created_by: 'seed',
        created_at: null,
        updated_by: null,
        updated_at: null,
        statuses: { id: 's1', code: 'ACTIVE', name: 'Active' },
        group_permission_users: [],
        group_permission_details: [],
      },
    ]);
    prisma.menus.findMany.mockResolvedValueOnce([]);

    const res = await service.findAll();
    expect(res.success).toBe(true);
    expect(res.data).toHaveLength(1);
    expect(res.data![0].summary.total_users).toBe(0);
  });

  it('findOne throws NotFound (→ HTTP 404) when missing', async () => {
    prisma.group_permissions.findFirst.mockResolvedValueOnce(null);
    prisma.menus.findMany.mockResolvedValueOnce([]);
    await expect(service.findOne('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('findByUserId throws NotFound when user does not exist', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(null);
    await expect(service.findByUserId('nope')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
