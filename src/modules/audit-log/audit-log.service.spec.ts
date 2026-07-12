import { Test, TestingModule } from '@nestjs/testing';
import { AUDIT_ACTION_TYPE } from '../../constants';
import { PrismaService } from '../../database/prisma.service';
import { AuditLogService } from './audit-log.service';

describe('AuditLogService', () => {
  let service: AuditLogService;

  const prisma = {
    audit_logs: {
      create: jest.fn().mockResolvedValue({}),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      findUnique: jest.fn(),
    },
    $transaction: jest.fn((ops: unknown[]) => Promise.all(ops)),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuditLogService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<AuditLogService>(AuditLogService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('record() writes an audit_logs row', async () => {
    await service.record({
      eventCode: 'USER_UPDATED',
      eventName: 'User updated',
      moduleCode: 'USER',
      actionType: AUDIT_ACTION_TYPE.UPDATE,
      entityType: 'user',
      entityId: 'u1',
    });
    expect(prisma.audit_logs.create).toHaveBeenCalledTimes(1);
  });

  it('record() never throws even if the DB write fails', async () => {
    prisma.audit_logs.create.mockRejectedValueOnce(new Error('db down'));
    await expect(
      service.record({
        eventCode: 'X',
        eventName: 'X',
        moduleCode: 'X',
        actionType: AUDIT_ACTION_TYPE.CREATE,
      }),
    ).resolves.toBeUndefined();
  });

  it('findAll() returns an array of logs', async () => {
    const res = await service.findAll({ limit: 100 });
    expect(res.success).toBe(true);
    expect(Array.isArray(res.data)).toBe(true);
    expect(res.data).toHaveLength(0);
  });
});
