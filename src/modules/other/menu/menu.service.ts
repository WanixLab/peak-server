import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { ServiceResponse } from '../../../response';
import { ListMenusDto } from './dto/list-menus.dto';
import { MenuModel, PagedMenuModel } from './entity/menu.model';
import { toMenuModel } from './mapper/menu.mapper';
import { menuSelect } from './select/menu.select';

// แคตตาล็อกเมนูของระบบ อ่านอย่างเดียว — เมนูถูกตั้งค่าผ่านฐานข้อมูลโดยตรง
// จึงไม่มี mutation และไม่ต้องบันทึก audit log ในโมดูลนี้
//
// NOTE: endpoint นี้คืนเมนูเป็น "รายการแบน" พร้อม parent_id ให้หน้าบ้านเอาไปประกอบเอง
// ถ้าต้องการ tree พร้อม action ของแต่ละเมนูสำหรับตั้งสิทธิ์ ให้ใช้
// GET /api/group-permissions/available-menus แทน
@Injectable()
export class MenuService {
  constructor(private readonly prisma: PrismaService) {}

  /** รายการเมนูที่ active เท่านั้น เรียงตาม sort_order แล้วค่อยชื่อ + แบ่งหน้า/ค้นหา */
  async findAll(query: ListMenusDto): Promise<ServiceResponse<PagedMenuModel>> {
    const where: Prisma.menusWhereInput = { is_active: true };
    if (query.root_only) {
      where.parent_id = null;
    } else if (query.parent_id) {
      where.parent_id = query.parent_id;
    }
    if (query.keyword) {
      where.OR = [
        { name: { contains: query.keyword, mode: 'insensitive' } },
        { path: { contains: query.keyword, mode: 'insensitive' } },
      ];
    }

    const [rows, total_count] = await Promise.all([
      this.prisma.menus.findMany({
        where,
        select: menuSelect,
        // null ของ sort_order ให้ไปท้ายสุด แล้วค่อยเรียงชื่อ
        orderBy: [
          { sort_order: { sort: 'asc', nulls: 'last' } },
          { name: 'asc' },
        ],
        skip: query.page * query.page_size,
        take: query.page_size,
      }),
      this.prisma.menus.count({ where }),
    ]);

    return ServiceResponse.ok(
      { items: rows.map(toMenuModel), total_count },
      'Menus retrieved successfully',
    );
  }

  async findOne(id: string): Promise<ServiceResponse<MenuModel>> {
    const row = await this.prisma.menus.findUnique({
      where: { id },
      select: menuSelect,
    });
    if (!row) {
      throw new NotFoundException('Menu not found');
    }

    return ServiceResponse.ok(toMenuModel(row), 'Menu retrieved successfully');
  }
}
