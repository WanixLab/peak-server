import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ServiceResponse } from '../../response';
import { ListMembersDto } from './dto/list-members.dto';
import { MemberModel } from './entity/member.model';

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

  async findAll(
    query: ListMembersDto,
  ): Promise<ServiceResponse<MemberModel[]>> {
    const members = await this.prisma.user.findMany({
      where: query.search
        ? { name: { contains: query.search, mode: 'insensitive' } }
        : undefined,
      select,
      orderBy: { created_at: 'desc' },
    });
    return ServiceResponse.ok<MemberModel[]>(members, 'ดึงรายชื่อสมาชิกสำเร็จ');
  }

  async findOne(id: string): Promise<ServiceResponse<MemberModel>> {
    const member = await this.prisma.user.findFirst({ where: { id }, select });
    if (!member) {
      throw new NotFoundException('Member not found');
    }
    return ServiceResponse.ok<MemberModel>(member, 'ดึงข้อมูลสมาชิกสำเร็จ');
  }
}
