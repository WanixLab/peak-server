import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../database/prisma.service';
import { MemberService } from './member.service';

describe('MemberService', () => {
  let service: MemberService;

  const prisma = {
    user: { findMany: jest.fn(), findFirst: jest.fn() },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [MemberService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = module.get<MemberService>(MemberService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('findAll returns members', async () => {
    prisma.user.findMany.mockResolvedValueOnce([{ id: '1', name: 'A' }]);
    const res = await service.findAll({});
    expect(res.success).toBe(true);
    expect(res.data).toHaveLength(1);
  });

  it('findOne throws NotFound when missing', async () => {
    prisma.user.findFirst.mockResolvedValueOnce(null);
    await expect(service.findOne('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
