import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ListMembersDto } from './dto/list-members.dto';

// Only expose safe fields (never the password).
const select = {
  id: true,
  username: true,
  name: true,
  email: true,
  code: true,
  is_active: true,
};

@Injectable()
export class MemberService {
  constructor(private readonly prisma: PrismaService) {}

  findAll(query: ListMembersDto) {
    return this.prisma.user.findMany({
      where: query.search
        ? { name: { contains: query.search, mode: 'insensitive' } }
        : undefined,
      select,
      orderBy: { created_at: 'desc' },
    });
  }

  async findOne(id: string) {
    const member = await this.prisma.user.findFirst({ where: { id }, select });
    if (!member) {
      throw new NotFoundException('Member not found');
    }
    return member;
  }
}
