import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { ServiceResponse } from '../../../response';
import { MenuTreeDto } from './dto/menu-tree.dto';
import { MenuModel, MenuTreeNodeModel } from './entity/menu.model';
import { toMenuModel, toMenuTree } from './mapper/menu.mapper';
import { menuSelect } from './select/menu.select';

// แคตตาล็อกเมนูของระบบ อ่านอย่างเดียว — เมนูถูกตั้งค่าผ่านฐานข้อมูลโดยตรง
// จึงไม่มี mutation และไม่ต้องบันทึก audit log ในโมดูลนี้
//
// NOTE: GET /menus คืนเมนูเป็น tree (เมนูหลัก + children) พร้อมใช้กับ sidebar เลย
// ถ้าต้องการ tree พร้อม action ของแต่ละเมนูสำหรับตั้งสิทธิ์ ให้ใช้
// GET /api/group-permissions/available-menus แทน

// เก็บเฉพาะ node ที่ตรง keyword หรือมีลูกหลานที่ตรง (เมนูแม่ติดมาด้วยเสมอ)
function filterTree(
  nodes: MenuTreeNodeModel[],
  keyword: string,
): MenuTreeNodeModel[] {
  const needle = keyword.toLowerCase();
  const result: MenuTreeNodeModel[] = [];
  for (const node of nodes) {
    const children = filterTree(node.children, keyword);
    const matched =
      node.name.toLowerCase().includes(needle) ||
      (node.path?.toLowerCase().includes(needle) ?? false);
    if (matched || children.length > 0) {
      result.push({ ...node, children });
    }
  }
  return result;
}

@Injectable()
export class MenuService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * เมนูที่ active ทั้งหมดในรูปแบบ tree
   *
   * ไม่แบ่งหน้า เพราะแคตตาล็อกเมนูมีไม่มาก และถ้าตัดหน้า tree จะขาดกลางคัน
   * การเรียง (sort_order น้อยไปมาก, null ท้ายสุด แล้วค่อยชื่อ) ทำใน toMenuTree
   */
  async findAll(
    query: MenuTreeDto,
  ): Promise<ServiceResponse<MenuTreeNodeModel[]>> {
    const rows = await this.prisma.menus.findMany({
      where: { is_active: true },
      select: menuSelect,
    });

    let tree = toMenuTree(rows);
    if (query.keyword) {
      tree = filterTree(tree, query.keyword);
    }

    return ServiceResponse.ok(tree, 'Menus retrieved successfully');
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
