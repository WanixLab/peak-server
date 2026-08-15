import { MenuModel, MenuTreeNodeModel } from '../entity/menu.model';
import { MenuRow } from '../select/menu.select';

export function toMenuModel(row: MenuRow): MenuModel {
  return {
    id: row.id,
    parent_id: row.parent_id,
    parent: row.menus,
    name: row.name,
    path: row.path,
    icon: row.icon,
    // sort_order เป็น Decimal ใน prisma → แปลงเป็น number ให้ตอบออก JSON สวย ๆ
    sort_order: row.sort_order == null ? null : Number(row.sort_order),
    is_active: row.is_active,
    created_by: row.created_by,
    created_at: row.created_at,
    updated_by: row.updated_by,
    updated_at: row.updated_at,
  };
}

// เรียง sort_order น้อยไปมาก (null ไปท้ายสุด) แล้วค่อยเรียงชื่อ
function compareMenu(a: MenuTreeNodeModel, b: MenuTreeNodeModel): number {
  if (a.sort_order == null && b.sort_order == null) {
    return a.name.localeCompare(b.name);
  }
  if (a.sort_order == null) return 1;
  if (b.sort_order == null) return -1;
  if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
  return a.name.localeCompare(b.name);
}

/**
 * ประกอบรายการแบน → tree (เมนูหลัก + children เป็นเมนูย่อย) แล้วเรียงทุกชั้น
 *
 * เมนูที่ parent_id ชี้ไปยังเมนูที่ไม่ได้อยู่ในชุดข้อมูล (เช่นเมนูแม่ถูกปิด is_active)
 * จะถูกยกขึ้นมาเป็นเมนูหลัก เพื่อไม่ให้หายไปจากผลลัพธ์
 */
export function toMenuTree(rows: MenuRow[]): MenuTreeNodeModel[] {
  const nodes = new Map<string, MenuTreeNodeModel>(
    rows.map((row) => {
      const { parent, ...rest } = toMenuModel(row);
      void parent; // tree บอกความสัมพันธ์อยู่แล้ว จึงไม่ต้องแนบเมนูแม่ซ้ำ
      return [row.id, { ...rest, children: [] }];
    }),
  );

  const roots: MenuTreeNodeModel[] = [];
  for (const node of nodes.values()) {
    const parent = node.parent_id ? nodes.get(node.parent_id) : undefined;
    if (parent) {
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  }

  const sortRecursively = (list: MenuTreeNodeModel[]): void => {
    list.sort(compareMenu);
    list.forEach((n) => sortRecursively(n.children));
  };
  sortRecursively(roots);
  return roots;
}
