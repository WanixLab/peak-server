import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../../database/prisma.service';
import { AuthUser } from '../../auth/decorators/current-user.decorator';
import { AuditLogService } from '../../audit-log/audit-log.service';
import { DepartmentService } from './department.service';

const makeDepartmentRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'd1',
  faculty_id: 'f1',
  code: 'CPE',
  name: 'Computer Engineering',
  description: null,
  is_active: true,
  created_by: 'seed',
  created_at: null,
  updated_by: null,
  updated_at: null,
  faculties: { id: 'f1', code: 'ENG', name: 'Engineering' },
  ...overrides,
});

const actor: AuthUser = {
  userId: 'u-admin',
  email: 'admin@example.com',
  username: 'admin',
};

describe('DepartmentService', () => {
  let service: DepartmentService;

  const prisma = {
    departments: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    faculties: {
      findUnique: jest.fn(),
    },
  };

  const auditLog = {
    record: jest.fn(),
    track: jest.fn(),
  };

  const listQuery = () => ({
    page: 0,
    page_size: 25,
    sort_dir: 'asc' as const,
  });

  beforeEach(async () => {
    jest.resetAllMocks();

    auditLog.track.mockImplementation(
      (_input: unknown, action: () => Promise<unknown>) => action(),
    );
    auditLog.record.mockResolvedValue(undefined);
    prisma.departments.findUnique.mockResolvedValue(makeDepartmentRow());
    prisma.faculties.findUnique.mockResolvedValue({ id: 'f1' });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DepartmentService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuditLogService, useValue: auditLog },
      ],
    }).compile();

    service = module.get<DepartmentService>(DepartmentService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('findAll', () => {
    it('returns paged results, active only, latest first', async () => {
      prisma.departments.findMany.mockResolvedValueOnce([makeDepartmentRow()]);
      prisma.departments.count.mockResolvedValueOnce(1);

      const res = await service.findAll(listQuery());

      expect(res.success).toBe(true);
      expect(res.data!.items).toHaveLength(1);
      expect(res.data!.items[0].faculty.id).toBe('f1');
      expect(prisma.departments.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ is_active: true }),
          orderBy: { created_at: 'desc' },
        }),
      );
    });
  });

  describe('findOne', () => {
    it('throws NotFound when missing', async () => {
      prisma.departments.findUnique.mockResolvedValueOnce(null);

      await expect(service.findOne('missing')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('create', () => {
    it('rejects when the faculty does not exist', async () => {
      prisma.faculties.findUnique.mockResolvedValueOnce(null);

      await expect(
        service.create(
          { faculty_id: 'missing', code: 'CPE', name: 'Computer Eng' },
          actor,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.departments.create).not.toHaveBeenCalled();
    });

    it('creates a department and returns the full model', async () => {
      prisma.departments.create.mockResolvedValueOnce({ id: 'd1' });

      const res = await service.create(
        { faculty_id: 'f1', code: 'CPE', name: 'Computer Eng' },
        actor,
      );

      expect(res.success).toBe(true);
      expect(prisma.departments.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ faculty_id: 'f1', code: 'CPE' }),
        }),
      );
    });
  });

  describe('remove', () => {
    it('soft deletes the department', async () => {
      prisma.departments.update.mockResolvedValueOnce({ id: 'd1' });

      const res = await service.remove('d1', actor);

      expect(res.success).toBe(true);
      expect(prisma.departments.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ is_active: false }),
        }),
      );
    });
  });
});
