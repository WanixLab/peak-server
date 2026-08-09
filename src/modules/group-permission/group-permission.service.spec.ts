import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../database/prisma.service';
import { AuthUser } from '../auth/decorators/current-user.decorator';
import { AuditLogService } from '../audit-log/audit-log.service';
import { GroupPermissionService } from './group-permission.service';

// row เต็ม 1 กลุ่ม ตาม groupPermissionSelect (ไว้ป้อน findFirst/findMany)
const makeGroupRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'g1',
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
  group_permission_scopes: [],
  ...overrides,
});

const actor: AuthUser = {
  userId: 'u-admin',
  email: 'admin@example.com',
  username: 'admin',
};

describe('GroupPermissionService', () => {
  let service: GroupPermissionService;

  const prisma = {
    group_permissions: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    group_permission_users: {
      findMany: jest.fn(),
      createMany: jest.fn(),
      deleteMany: jest.fn(),
    },
    group_permission_details: {
      findMany: jest.fn(),
      createMany: jest.fn(),
      deleteMany: jest.fn(),
    },
    group_permission_scopes: {
      findMany: jest.fn(),
      createMany: jest.fn(),
      deleteMany: jest.fn(),
    },
    menus: { findMany: jest.fn() },
    menu_actions: { findMany: jest.fn() },
    departments: { findMany: jest.fn() },
    user: { findUnique: jest.fn(), findMany: jest.fn() },
    statuses: { findUnique: jest.fn() },
    $transaction: jest.fn(),
  };

  const auditLog = {
    record: jest.fn(),
    // track แค่รัน action ที่ส่งมา แล้วคืนผลลัพธ์ (ข้าม resolveEntityId)
    track: jest.fn(),
  };

  beforeEach(async () => {
    jest.resetAllMocks();

    // ค่า default ที่หลาย ๆ เทสต์ใช้ร่วมกัน — เทสต์ override เฉพาะจุดที่สนใจ
    auditLog.track.mockImplementation(
      (_input: unknown, action: () => Promise<unknown>) => action(),
    );
    auditLog.record.mockResolvedValue(undefined);
    prisma.menus.findMany.mockResolvedValue([]);
    prisma.group_permissions.findFirst.mockResolvedValue(makeGroupRow());
    prisma.statuses.findUnique.mockResolvedValue({ id: 's1' });
    // $transaction(callback) จริง ๆ รัน callback พร้อม tx client — ในเทสต์ให้ callback
    // ได้ mock ตัวเดียวกับ `prisma` เลย เพื่อให้ tx.xxx() ชี้ไปที่ jest.fn() เดิมที่ assert อยู่
    prisma.$transaction.mockImplementation((arg: unknown) =>
      typeof arg === 'function'
        ? (arg as (tx: unknown) => unknown)(prisma)
        : arg,
    );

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

  // ==========================================================================
  // Read
  // ==========================================================================

  describe('findAll', () => {
    const listQuery = () => ({
      page: 0,
      page_size: 25,
      sort_dir: 'asc' as const,
    });

    it('returns mapped groups with a computed summary', async () => {
      prisma.group_permissions.findMany.mockResolvedValueOnce([makeGroupRow()]);
      prisma.group_permissions.count.mockResolvedValueOnce(1);

      const res = await service.findAll(listQuery());

      expect(res.success).toBe(true);
      expect(res.data!.items).toHaveLength(1);
      expect(res.data!.total_count).toBe(1);
      expect(res.data!.items[0].summary.total_users).toBe(0);
      // ดึงเฉพาะกลุ่มที่ active
      expect(prisma.group_permissions.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { is_active: true } }),
      );
    });
  });

  describe('findOne', () => {
    it('returns the full model when the group exists', async () => {
      prisma.group_permissions.findFirst.mockResolvedValueOnce(
        makeGroupRow({ id: 'g9', name: 'Ops' }),
      );

      const res = await service.findOne('g9');

      expect(res.success).toBe(true);
      expect(res.data!.id).toBe('g9');
      expect(res.data!.name).toBe('Ops');
    });

    it('throws NotFound (→ HTTP 404) when missing', async () => {
      prisma.group_permissions.findFirst.mockResolvedValueOnce(null);

      await expect(service.findOne('missing')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('findByUserId', () => {
    it('throws NotFound when the user does not exist', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(null);

      await expect(service.findByUserId('nope')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('aggregates groups from every active membership', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'u1' });
      prisma.group_permission_users.findMany.mockResolvedValueOnce([
        {
          group_permissions: {
            id: 'g1',
            name: 'Admin',
            group_permission_details: [
              {
                menu_id: 'm1',
                menu_actions: {
                  id: 'a1',
                  action_code: 'view',
                  description: null,
                },
              },
            ],
          },
        },
        {
          group_permissions: {
            id: 'g2',
            name: 'Ops',
            group_permission_details: [],
          },
        },
      ]);

      const res = await service.findByUserId('u1');

      expect(res.success).toBe(true);
      expect(res.data!.user_id).toBe('u1');
      expect(res.data!.groups.map((g) => g.id)).toEqual(['g1', 'g2']);
    });
  });

  describe('availableMenus', () => {
    it('returns the menu catalog', async () => {
      prisma.menus.findMany.mockResolvedValueOnce([]);

      const res = await service.availableMenus();

      expect(res.success).toBe(true);
      expect(res.data).toEqual([]);
    });
  });

  // ==========================================================================
  // Write — group
  // ==========================================================================

  describe('create', () => {
    it('creates the group and returns the full model', async () => {
      prisma.group_permissions.create.mockResolvedValueOnce({ id: 'g1' });

      const res = await service.create(
        { name: 'New group', status_id: 's1' },
        actor,
      );

      expect(res.success).toBe(true);
      expect(prisma.group_permissions.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            name: 'New group',
            created_by: 'admin',
          }),
        }),
      );
    });

    it('throws BadRequest when status_id does not exist', async () => {
      prisma.statuses.findUnique.mockResolvedValueOnce(null);

      await expect(
        service.create({ name: 'New group', status_id: 'missing' }, actor),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.group_permissions.create).not.toHaveBeenCalled();
    });

    it('bundles users/menus/scopes into the same transaction as the group insert', async () => {
      prisma.group_permissions.create.mockResolvedValueOnce({ id: 'g1' });
      prisma.user.findMany.mockResolvedValueOnce([{ id: 'u1' }]);
      prisma.menu_actions.findMany.mockResolvedValueOnce([
        { id: 'a1', menu_id: 'm1' },
      ]);
      prisma.departments.findMany.mockResolvedValueOnce([
        { id: 'd1', faculty_id: 'f1' },
      ]);

      await service.create(
        {
          name: 'New group',
          status_id: 's1',
          user_ids: ['u1'],
          menus: [{ menu_id: 'm1', menu_action_ids: ['a1'] }],
          scopes: [{ faculty_id: 'f1', department_id: 'd1' }],
        },
        actor,
      );

      expect(prisma.$transaction).toHaveBeenCalled();
      expect(prisma.group_permission_users.createMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: [
            expect.objectContaining({
              user_id: 'u1',
              group_permission_id: 'g1',
            }),
          ],
        }),
      );
      expect(prisma.group_permission_details.createMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: [
            expect.objectContaining({
              menu_id: 'm1',
              menu_action_id: 'a1',
              group_permission_id: 'g1',
            }),
          ],
        }),
      );
      expect(prisma.group_permission_scopes.createMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: [
            expect.objectContaining({
              faculty_id: 'f1',
              department_id: 'd1',
              group_permission_id: 'g1',
            }),
          ],
        }),
      );
    });

    it('rejects the whole create when a bundled user id is unknown (fails before opening a transaction)', async () => {
      prisma.user.findMany.mockResolvedValueOnce([]); // u1 หาย

      await expect(
        service.create(
          { name: 'New group', status_id: 's1', user_ids: ['u1'] },
          actor,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.group_permissions.create).not.toHaveBeenCalled();
    });

    it('propagates an error from inside the transaction (no group survives a failed bundled insert)', async () => {
      prisma.group_permissions.create.mockResolvedValueOnce({ id: 'g1' });
      prisma.user.findMany.mockResolvedValueOnce([{ id: 'u1' }]);
      prisma.group_permission_users.createMany.mockRejectedValueOnce(
        new Error('db exploded'),
      );

      await expect(
        service.create(
          { name: 'New group', status_id: 's1', user_ids: ['u1'] },
          actor,
        ),
      ).rejects.toThrow('db exploded');
    });
  });

  describe('update', () => {
    it('updates fields and stamps updated_by', async () => {
      prisma.group_permissions.findUnique.mockResolvedValueOnce({
        id: 'g1',
        is_system: false,
      });
      prisma.group_permissions.update.mockResolvedValueOnce({ id: 'g1' });

      const res = await service.update('g1', { name: 'Renamed' }, actor);

      expect(res.success).toBe(true);
      expect(prisma.group_permissions.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'g1' },
          data: expect.objectContaining({
            name: 'Renamed',
            updated_by: 'admin',
          }),
        }),
      );
    });

    it('throws NotFound when the group is missing', async () => {
      prisma.group_permissions.findUnique.mockResolvedValueOnce(null);

      await expect(
        service.update('missing', { name: 'x' }, actor),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('throws BadRequest when the new status_id does not exist', async () => {
      prisma.statuses.findUnique.mockResolvedValueOnce(null);

      await expect(
        service.update('g1', { status_id: 'missing' }, actor),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.group_permissions.update).not.toHaveBeenCalled();
    });

    it('syncs bundled users/menus/scopes together with the field update, in one transaction', async () => {
      prisma.group_permissions.findUnique.mockResolvedValueOnce({
        id: 'g1',
        is_system: false,
      });
      prisma.group_permissions.update.mockResolvedValueOnce({ id: 'g1' });
      prisma.user.findMany.mockResolvedValueOnce([{ id: 'u1' }]);
      prisma.menu_actions.findMany.mockResolvedValueOnce([
        { id: 'a1', menu_id: 'm1' },
      ]);
      prisma.departments.findMany.mockResolvedValueOnce([
        { id: 'd1', faculty_id: 'f1' },
      ]);
      prisma.group_permission_users.findMany.mockResolvedValueOnce([]);
      prisma.group_permission_details.findMany.mockResolvedValueOnce([]);
      prisma.group_permission_scopes.findMany.mockResolvedValueOnce([]);

      await service.update(
        'g1',
        {
          name: 'Renamed',
          user_ids: ['u1'],
          menus: [{ menu_id: 'm1', menu_action_ids: ['a1'] }],
          scopes: [{ faculty_id: 'f1', department_id: 'd1' }],
        },
        actor,
      );

      expect(prisma.$transaction).toHaveBeenCalled();
      expect(prisma.group_permissions.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ name: 'Renamed' }),
        }),
      );
      expect(prisma.group_permission_users.createMany).toHaveBeenCalled();
      expect(prisma.group_permission_details.createMany).toHaveBeenCalled();
      expect(prisma.group_permission_scopes.createMany).toHaveBeenCalled();
    });

    it('leaves users/menus/scopes untouched when those fields are omitted', async () => {
      prisma.group_permissions.findUnique.mockResolvedValueOnce({
        id: 'g1',
        is_system: false,
      });
      prisma.group_permissions.update.mockResolvedValueOnce({ id: 'g1' });

      await service.update('g1', { name: 'Renamed' }, actor);

      expect(prisma.group_permission_users.createMany).not.toHaveBeenCalled();
      expect(prisma.group_permission_details.createMany).not.toHaveBeenCalled();
      expect(prisma.group_permission_scopes.createMany).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('soft-deletes by setting is_active=false', async () => {
      prisma.group_permissions.findUnique.mockResolvedValueOnce({
        id: 'g1',
        is_system: false,
      });
      prisma.group_permissions.update.mockResolvedValueOnce({ id: 'g1' });

      const res = await service.remove('g1', actor);

      expect(res.success).toBe(true);
      expect(res.data).toBeNull();
      expect(prisma.group_permissions.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'g1' },
          data: expect.objectContaining({ is_active: false }),
        }),
      );
    });

    it('forbids deleting a system group', async () => {
      prisma.group_permissions.findUnique.mockResolvedValueOnce({
        id: 'g1',
        is_system: true,
      });

      await expect(service.remove('g1', actor)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(prisma.group_permissions.update).not.toHaveBeenCalled();
    });
  });

  // ==========================================================================
  // Write — members
  // ==========================================================================

  describe('addUsers', () => {
    it('appends only members that are not already in the group', async () => {
      prisma.group_permissions.findUnique.mockResolvedValueOnce({
        id: 'g1',
        is_system: false,
      });
      prisma.user.findMany.mockResolvedValueOnce([{ id: 'u1' }, { id: 'u2' }]);
      prisma.group_permission_users.findMany.mockResolvedValueOnce([
        { user_id: 'u1' },
      ]);

      await service.addUsers('g1', { user_ids: ['u1', 'u2'] }, actor);

      const arg = prisma.group_permission_users.createMany.mock.calls[0][0];
      expect(arg.data).toHaveLength(1);
      expect(arg.data[0]).toEqual(
        expect.objectContaining({ user_id: 'u2', group_permission_id: 'g1' }),
      );
    });

    it('rejects unknown user ids with BadRequest', async () => {
      prisma.group_permissions.findUnique.mockResolvedValueOnce({
        id: 'g1',
        is_system: false,
      });
      prisma.user.findMany.mockResolvedValueOnce([{ id: 'u1' }]); // u2 หาย

      await expect(
        service.addUsers('g1', { user_ids: ['u1', 'u2'] }, actor),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.group_permission_users.createMany).not.toHaveBeenCalled();
    });

    it('skips the insert when everyone is already a member', async () => {
      prisma.group_permissions.findUnique.mockResolvedValueOnce({
        id: 'g1',
        is_system: false,
      });
      prisma.user.findMany.mockResolvedValueOnce([{ id: 'u1' }]);
      prisma.group_permission_users.findMany.mockResolvedValueOnce([
        { user_id: 'u1' },
      ]);

      await service.addUsers('g1', { user_ids: ['u1'] }, actor);

      expect(prisma.group_permission_users.createMany).not.toHaveBeenCalled();
    });
  });

  describe('syncUsers', () => {
    it('adds missing and removes members not in the desired set', async () => {
      prisma.group_permissions.findUnique.mockResolvedValueOnce({
        id: 'g1',
        is_system: false,
      });
      prisma.user.findMany.mockResolvedValueOnce([{ id: 'u2' }, { id: 'u3' }]);
      prisma.group_permission_users.findMany.mockResolvedValueOnce([
        { id: 'r1', user_id: 'u1' }, // จะโดนลบ (ไม่อยู่ใน desired)
        { id: 'r2', user_id: 'u2' }, // คงไว้
      ]);

      await service.syncUsers('g1', { user_ids: ['u2', 'u3'] }, actor);

      expect(prisma.group_permission_users.deleteMany).toHaveBeenCalledWith({
        where: { id: { in: ['r1'] } },
      });
      const createArg =
        prisma.group_permission_users.createMany.mock.calls[0][0];
      expect(createArg.data).toHaveLength(1);
      expect(createArg.data[0]).toEqual(
        expect.objectContaining({ user_id: 'u3' }),
      );
      expect(prisma.$transaction).toHaveBeenCalled();
    });
  });

  // ==========================================================================
  // Write — menu permissions
  // ==========================================================================

  describe('addMenus', () => {
    it('dedupes pairs and inserts only the ones not already granted', async () => {
      prisma.group_permissions.findUnique.mockResolvedValueOnce({
        id: 'g1',
        is_system: false,
      });
      prisma.menu_actions.findMany.mockResolvedValueOnce([
        { id: 'a1', menu_id: 'm1' },
        { id: 'a2', menu_id: 'm1' },
      ]);
      prisma.group_permission_details.findMany.mockResolvedValueOnce([
        { menu_id: 'm1', menu_action_id: 'a1' }, // มีแล้ว
      ]);

      await service.addMenus(
        'g1',
        {
          menus: [{ menu_id: 'm1', menu_action_ids: ['a1', 'a1', 'a2'] }],
        },
        actor,
      );

      const arg = prisma.group_permission_details.createMany.mock.calls[0][0];
      expect(arg.data).toHaveLength(1);
      expect(arg.data[0]).toEqual(
        expect.objectContaining({ menu_id: 'm1', menu_action_id: 'a2' }),
      );
    });

    it('rejects an unknown menu action id', async () => {
      prisma.group_permissions.findUnique.mockResolvedValueOnce({
        id: 'g1',
        is_system: false,
      });
      prisma.menu_actions.findMany.mockResolvedValueOnce([]); // ไม่พบ

      await expect(
        service.addMenus(
          'g1',
          { menus: [{ menu_id: 'm1', menu_action_ids: ['aX'] }] },
          actor,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects an action that belongs to a different menu', async () => {
      prisma.group_permissions.findUnique.mockResolvedValueOnce({
        id: 'g1',
        is_system: false,
      });
      prisma.menu_actions.findMany.mockResolvedValueOnce([
        { id: 'a1', menu_id: 'm2' }, // a1 เป็นของ m2 ไม่ใช่ m1
      ]);

      await expect(
        service.addMenus(
          'g1',
          { menus: [{ menu_id: 'm1', menu_action_ids: ['a1'] }] },
          actor,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('syncMenus', () => {
    it('adds missing pairs and removes pairs no longer requested', async () => {
      prisma.group_permissions.findUnique.mockResolvedValueOnce({
        id: 'g1',
        is_system: false,
      });
      prisma.menu_actions.findMany.mockResolvedValueOnce([
        { id: 'a1', menu_id: 'm1' },
        { id: 'a2', menu_id: 'm1' },
      ]);
      prisma.group_permission_details.findMany.mockResolvedValueOnce([
        { id: 'd1', menu_id: 'm1', menu_action_id: 'a1' }, // คงไว้
        { id: 'd2', menu_id: 'm1', menu_action_id: 'a3' }, // จะโดนลบ
      ]);

      await service.syncMenus(
        'g1',
        { menus: [{ menu_id: 'm1', menu_action_ids: ['a1', 'a2'] }] },
        actor,
      );

      expect(prisma.group_permission_details.deleteMany).toHaveBeenCalledWith({
        where: { id: { in: ['d2'] } },
      });
      const createArg =
        prisma.group_permission_details.createMany.mock.calls[0][0];
      expect(createArg.data).toHaveLength(1);
      expect(createArg.data[0]).toEqual(
        expect.objectContaining({ menu_id: 'm1', menu_action_id: 'a2' }),
      );
      expect(prisma.$transaction).toHaveBeenCalled();
    });
  });

  describe('addScopes', () => {
    it('dedupes pairs and inserts only the ones not already granted', async () => {
      prisma.group_permissions.findUnique.mockResolvedValueOnce({
        id: 'g1',
        is_system: false,
      });
      prisma.departments.findMany.mockResolvedValueOnce([
        { id: 'd1', faculty_id: 'f1' },
        { id: 'd2', faculty_id: 'f1' },
      ]);
      prisma.group_permission_scopes.findMany.mockResolvedValueOnce([
        { faculty_id: 'f1', department_id: 'd1' }, // มีแล้ว
      ]);

      await service.addScopes(
        'g1',
        {
          scopes: [
            { faculty_id: 'f1', department_id: 'd1' },
            { faculty_id: 'f1', department_id: 'd2' },
          ],
        },
        actor,
      );

      const arg = prisma.group_permission_scopes.createMany.mock.calls[0][0];
      expect(arg.data).toHaveLength(1);
      expect(arg.data[0]).toEqual(
        expect.objectContaining({ faculty_id: 'f1', department_id: 'd2' }),
      );
    });

    it('rejects an unknown department id', async () => {
      prisma.group_permissions.findUnique.mockResolvedValueOnce({
        id: 'g1',
        is_system: false,
      });
      prisma.departments.findMany.mockResolvedValueOnce([]); // ไม่พบ

      await expect(
        service.addScopes(
          'g1',
          { scopes: [{ faculty_id: 'f1', department_id: 'dX' }] },
          actor,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects a department that belongs to a different faculty', async () => {
      prisma.group_permissions.findUnique.mockResolvedValueOnce({
        id: 'g1',
        is_system: false,
      });
      prisma.departments.findMany.mockResolvedValueOnce([
        { id: 'd1', faculty_id: 'f2' }, // d1 เป็นของ f2 ไม่ใช่ f1
      ]);

      await expect(
        service.addScopes(
          'g1',
          { scopes: [{ faculty_id: 'f1', department_id: 'd1' }] },
          actor,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('syncScopes', () => {
    it('adds missing pairs and removes pairs no longer requested', async () => {
      prisma.group_permissions.findUnique.mockResolvedValueOnce({
        id: 'g1',
        is_system: false,
      });
      prisma.departments.findMany.mockResolvedValueOnce([
        { id: 'd1', faculty_id: 'f1' },
        { id: 'd2', faculty_id: 'f1' },
      ]);
      prisma.group_permission_scopes.findMany.mockResolvedValueOnce([
        { id: 's1', faculty_id: 'f1', department_id: 'd1' }, // คงไว้
        { id: 's2', faculty_id: 'f1', department_id: 'd3' }, // จะโดนลบ
      ]);

      await service.syncScopes(
        'g1',
        {
          scopes: [
            { faculty_id: 'f1', department_id: 'd1' },
            { faculty_id: 'f1', department_id: 'd2' },
          ],
        },
        actor,
      );

      expect(prisma.group_permission_scopes.deleteMany).toHaveBeenCalledWith({
        where: { id: { in: ['s2'] } },
      });
      const createArg =
        prisma.group_permission_scopes.createMany.mock.calls[0][0];
      expect(createArg.data).toHaveLength(1);
      expect(createArg.data[0]).toEqual(
        expect.objectContaining({ faculty_id: 'f1', department_id: 'd2' }),
      );
      expect(prisma.$transaction).toHaveBeenCalled();
    });
  });
});
