import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../../database/prisma.service';
import { AuthUser } from '../../auth/decorators/current-user.decorator';
import { AuditLogService } from '../../audit-log/audit-log.service';
import { FacultyService } from './faculty.service';

const makeFacultyRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'f1',
  code: 'ENG',
  name: 'Engineering',
  description: null,
  is_active: true,
  created_by: 'seed',
  created_at: null,
  updated_by: null,
  updated_at: null,
  ...overrides,
});

const actor: AuthUser = {
  userId: 'u-admin',
  email: 'admin@example.com',
  username: 'admin',
};

describe('FacultyService', () => {
  let service: FacultyService;

  const prisma = {
    faculties: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    departments: {
      count: jest.fn(),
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
    prisma.faculties.findUnique.mockResolvedValue(makeFacultyRow());

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FacultyService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuditLogService, useValue: auditLog },
      ],
    }).compile();

    service = module.get<FacultyService>(FacultyService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('findAll', () => {
    it('returns paged results, active only, latest first', async () => {
      prisma.faculties.findMany.mockResolvedValueOnce([makeFacultyRow()]);
      prisma.faculties.count.mockResolvedValueOnce(1);

      const res = await service.findAll(listQuery());

      expect(res.success).toBe(true);
      expect(res.data!.items).toHaveLength(1);
      expect(res.data!.total_count).toBe(1);
      expect(prisma.faculties.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ is_active: true }),
          orderBy: { created_at: 'desc' },
        }),
      );
    });
  });

  describe('findOne', () => {
    it('throws NotFound when missing', async () => {
      prisma.faculties.findUnique.mockResolvedValueOnce(null);

      await expect(service.findOne('missing')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('create', () => {
    it('creates a faculty and returns the full model', async () => {
      prisma.faculties.create.mockResolvedValueOnce({ id: 'f1' });

      const res = await service.create(
        { code: 'ENG', name: 'Engineering' },
        actor,
      );

      expect(res.success).toBe(true);
      expect(prisma.faculties.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ code: 'ENG', name: 'Engineering' }),
        }),
      );
    });
  });

  describe('update', () => {
    it('throws NotFound when the faculty does not exist', async () => {
      prisma.faculties.findUnique.mockResolvedValueOnce(null);

      await expect(
        service.update('missing', { name: 'x' }, actor),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('remove', () => {
    it('blocks deletion when active departments exist', async () => {
      prisma.departments.count.mockResolvedValueOnce(1);

      await expect(service.remove('f1', actor)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(prisma.faculties.update).not.toHaveBeenCalled();
    });

    it('soft deletes when no active departments remain', async () => {
      prisma.departments.count.mockResolvedValueOnce(0);
      prisma.faculties.update.mockResolvedValueOnce({ id: 'f1' });

      const res = await service.remove('f1', actor);

      expect(res.success).toBe(true);
      expect(prisma.faculties.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ is_active: false }),
        }),
      );
    });
  });
});
