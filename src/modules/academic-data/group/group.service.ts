import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';
import { PrismaService } from '../../../database/prisma.service';
import { ServiceResponse } from '../../../response';
import { ListGroupMembersDto } from './dto/list-group-members.dto';
import {
  GroupModel,
  PagedGroupMemberModel,
  PagedGroupModel,
} from './entity/group.model';
import { toGroupMemberModel, toGroupModel } from './mapper/group.mapper';
import { groupMemberSelect, groupSelect } from './select/group.select';

// master data อ่านอย่างเดียว — กลุ่มและสมาชิกกลุ่มสร้าง/แก้ไขผ่านฐานข้อมูลโดยตรง
// จึงไม่มี mutation และไม่ต้องบันทึก audit log ในโมดูลนี้
@Injectable()
export class GroupService {
  constructor(private readonly prisma: PrismaService) {}

  /** รายการกลุ่มที่ active เท่านั้น เรียงล่าสุดขึ้นก่อน + แบ่งหน้า/ค้นหา */
  async findAll(
    query: PaginationQueryDto,
  ): Promise<ServiceResponse<PagedGroupModel>> {
    const where: Prisma.groupsWhereInput = { is_active: true };
    if (query.keyword) {
      where.name = { contains: query.keyword, mode: 'insensitive' };
    }

    const [rows, total_count] = await Promise.all([
      this.prisma.groups.findMany({
        where,
        select: groupSelect,
        orderBy: { created_at: 'desc' },
        skip: query.page * query.page_size,
        take: query.page_size,
      }),
      this.prisma.groups.count({ where }),
    ]);

    return ServiceResponse.ok(
      { items: rows.map(toGroupModel), total_count },
      'Groups retrieved successfully',
    );
  }

  async findOne(id: string): Promise<ServiceResponse<GroupModel>> {
    const row = await this.prisma.groups.findUnique({
      where: { id },
      select: groupSelect,
    });
    if (!row) {
      throw new NotFoundException('Group not found');
    }

    return ServiceResponse.ok(
      toGroupModel(row),
      'Group retrieved successfully',
    );
  }

  /** สมาชิกของกลุ่มในรายวิชาหนึ่ง — ต้องระบุ course_id เสมอ (ดู ListGroupMembersDto) */
  async findMembers(
    id: string,
    query: ListGroupMembersDto,
  ): Promise<ServiceResponse<PagedGroupMemberModel>> {
    await this.ensureExists(id);

    const where: Prisma.group_membersWhereInput = {
      group_id: id,
      course_id: query.course_id,
      is_active: true,
    };
    if (query.keyword) {
      where.users = {
        OR: [
          { username: { contains: query.keyword, mode: 'insensitive' } },
          { name: { contains: query.keyword, mode: 'insensitive' } },
        ],
      };
    }

    const [rows, total_count] = await Promise.all([
      this.prisma.group_members.findMany({
        where,
        select: groupMemberSelect,
        orderBy: { created_at: 'desc' },
        skip: query.page * query.page_size,
        take: query.page_size,
      }),
      this.prisma.group_members.count({ where }),
    ]);

    return ServiceResponse.ok(
      { items: rows.map(toGroupMemberModel), total_count },
      'Group members retrieved successfully',
    );
  }

  private async ensureExists(id: string): Promise<void> {
    const row = await this.prisma.groups.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!row) {
      throw new NotFoundException('Group not found');
    }
  }
}
