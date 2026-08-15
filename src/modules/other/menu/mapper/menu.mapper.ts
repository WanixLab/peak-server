import { MenuModel } from '../entity/menu.model';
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
