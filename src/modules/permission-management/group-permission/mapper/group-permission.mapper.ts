import {
  GroupMenuNodeModel,
  GroupPermissionListItemModel,
  GroupPermissionModel,
  UserMenuNodeModel,
  UserPermissionGroupModel,
  UserPermissionModel,
} from '../entity/group-permission.model';
import {
  GroupPermissionListRow,
  GroupPermissionRow,
  MenuTreeRow,
} from '../select/group-permission.select';

type MenuWithActions = MenuTreeRow & {
  menu_actions: {
    id: string;
    action_code: string;
    description: string | null;
  }[];
};

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

type MenuMap = Map<string, MenuTreeRow>;

function toMenuMap(menus: MenuTreeRow[]): MenuMap {
  return new Map(menus.map((m) => [m.id, m]));
}

// sort_order เป็น Decimal ใน prisma → แปลงเป็น number ให้ตอบออก JSON สวย ๆ
function sortOrderOf(m: MenuTreeRow): number | null {
  return m.sort_order == null ? null : Number(m.sort_order);
}

// node ที่มี sort_order + name → เรียง sort_order น้อยไปมาก (null ไปท้าย) แล้วค่อยชื่อ
function compareMenu(
  a: { sort_order: number | null; name: string },
  b: { sort_order: number | null; name: string },
): number {
  if (a.sort_order == null && b.sort_order == null) {
    return a.name.localeCompare(b.name);
  }
  if (a.sort_order == null) return 1;
  if (b.sort_order == null) return -1;
  if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
  return a.name.localeCompare(b.name);
}

// รวม id ของเมนูที่ถูก grant + ต้นทาง (ancestor) ทุกชั้น
// เพื่อให้ tree มีเมนูแม่ครบ แม้กลุ่มจะไม่ได้ grant เมนูแม่ตรง ๆ
function collectWithAncestors(
  grantedIds: Iterable<string>,
  menuMap: MenuMap,
): Set<string> {
  const result = new Set<string>();
  for (const id of grantedIds) {
    let cursor: string | null = id;
    while (cursor && menuMap.has(cursor) && !result.has(cursor)) {
      result.add(cursor);
      cursor = menuMap.get(cursor)!.parent_id;
    }
  }
  return result;
}

// ประกอบ flat nodes → tree (nest ตาม parent_id) แล้วเรียงทุกชั้น
function assembleAndSort<
  T extends {
    id: string;
    parent_id: string | null;
    sort_order: number | null;
    name: string;
    children: T[];
  },
>(nodes: Map<string, T>): T[] {
  const roots: T[] = [];
  for (const node of nodes.values()) {
    const parent = node.parent_id ? nodes.get(node.parent_id) : undefined;
    if (parent) {
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  }
  const sortRecursively = (list: T[]): void => {
    list.sort(compareMenu);
    list.forEach((n) => sortRecursively(n.children));
  };
  sortRecursively(roots);
  return roots;
}

// ---------------------------------------------------------------------------
// tree builders
// ---------------------------------------------------------------------------

// admin view: เมนู + actions (แบบ object) ของกลุ่ม
function buildGroupMenuTree(
  details: {
    menu_id: string;
    menu_actions: {
      id: string;
      action_code: string;
      description: string | null;
    } | null;
  }[],
  menus: MenuTreeRow[],
): GroupMenuNodeModel[] {
  const menuMap = toMenuMap(menus);

  const grantedIds = new Set<string>();
  const actionsByMenu = new Map<
    string,
    Map<string, { id: string; action_code: string; description: string | null }>
  >();

  for (const d of details) {
    grantedIds.add(d.menu_id);
    if (!actionsByMenu.has(d.menu_id)) {
      actionsByMenu.set(d.menu_id, new Map());
    }
    if (d.menu_actions) {
      actionsByMenu.get(d.menu_id)!.set(d.menu_actions.id, d.menu_actions);
    }
  }

  const displayIds = collectWithAncestors(grantedIds, menuMap);
  const nodes = new Map<string, GroupMenuNodeModel>();

  for (const id of displayIds) {
    const m = menuMap.get(id)!;
    const actions = actionsByMenu.get(id);
    nodes.set(id, {
      id: m.id,
      parent_id: m.parent_id,
      name: m.name,
      path: m.path,
      icon: m.icon,
      sort_order: sortOrderOf(m),
      granted: grantedIds.has(id),
      actions: actions
        ? [...actions.values()].sort((a, b) =>
            a.action_code.localeCompare(b.action_code),
          )
        : [],
      children: [],
    });
  }

  return assembleAndSort(nodes);
}

// login view: เมนู + actions (แบบ string[]) ที่ user ทำได้
function buildUserMenuTree(
  details: {
    menu_id: string;
    menu_actions: {
      id: string;
      action_code: string;
      description: string | null;
    } | null;
  }[],
  menus: MenuTreeRow[],
): UserMenuNodeModel[] {
  const menuMap = toMenuMap(menus);

  const grantedIds = new Set<string>();
  const actionsByMenu = aggregateAclActions(details);

  for (const d of details) grantedIds.add(d.menu_id);

  const displayIds = collectWithAncestors(grantedIds, menuMap);
  const nodes = new Map<string, UserMenuNodeModel>();

  for (const id of displayIds) {
    const m = menuMap.get(id)!;
    const actions = actionsByMenu.get(id);
    nodes.set(id, {
      id: m.id,
      parent_id: m.parent_id,
      name: m.name,
      path: m.path,
      icon: m.icon,
      sort_order: sortOrderOf(m),
      actions: actions ? [...actions].sort() : [],
      children: [],
    });
  }

  return assembleAndSort(nodes);
}

// menuId → set ของ action_code (dedupe ข้ามกลุ่ม)
function aggregateAclActions(
  details: {
    menu_id: string;
    menu_actions: {
      id: string;
      action_code: string;
      description: string | null;
    } | null;
  }[],
): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>();
  for (const d of details) {
    if (!map.has(d.menu_id)) map.set(d.menu_id, new Set());
    if (d.menu_actions) map.get(d.menu_id)!.add(d.menu_actions.action_code);
  }
  return map;
}

// ---------------------------------------------------------------------------
// public mappers
// ---------------------------------------------------------------------------

/** แถวของหน้า list (get_group_permission_list) — ตัวเลขสรุปนับมาจาก DB */
export function toGroupPermissionListItemModel(
  row: GroupPermissionListRow,
): GroupPermissionListItemModel {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    is_system: row.is_system,
    is_full_access: false,
    is_active: row.is_active,
    status: { id: row.status_id, code: row.status_code, name: row.status_name },
    summary: {
      total_users: Number(row.total_users),
      total_menus: Number(row.total_menus),
      total_actions: Number(row.total_actions),
      total_scopes: Number(row.total_scopes),
    },
    created_by: row.created_by,
    created_at: row.created_at,
    updated_by: row.updated_by,
    updated_at: row.updated_at,
  };
}

/** group permission 1 รายการ (get_group_permission_detail) → พร้อม users, menus (tree) และ summary */
export function toGroupPermissionModel(
  row: GroupPermissionRow,
  menus: MenuTreeRow[],
): GroupPermissionModel {
  const users = row.users.map((gu) => ({
    id: gu.users.id,
    username: gu.users.username,
    name: gu.users.name,
    email: gu.users.email,
    profile_url: gu.users.profile_url,
    joined_at: gu.created_at ? new Date(gu.created_at) : null,
  }));

  const details = row.details;
  const distinctMenus = new Set(details.map((d) => d.menu_id));

  const scopes = row.scopes.map((s) => ({
    id: s.id,
    faculty: s.faculties,
    department: s.departments,
  }));

  return {
    id: row.id,
    name: row.name,
    description: row.description,
    is_system: row.is_system,
    is_full_access: false,
    is_active: row.is_active,
    status: { id: row.status_id, code: row.status_code, name: row.status_name },
    summary: {
      total_users: users.length,
      total_menus: distinctMenus.size,
      total_actions: details.length,
      total_scopes: scopes.length,
    },
    users,
    menus: buildGroupMenuTree(details, menus),
    scopes,
    created_by: row.created_by,
    created_at: row.created_at,
    updated_by: row.updated_by,
    updated_at: row.updated_at,
  };
}

/** สิทธิ์รวมของ user 1 คน (รวมทุกกลุ่ม) → ไว้ตอน login render เมนู */
export function toUserPermissionModel(
  userId: string,
  username: string,
  groups: UserPermissionGroupModel[],
  details: {
    menu_id: string;
    menu_actions: {
      id: string;
      action_code: string;
      description: string | null;
    } | null;
  }[],
  menus: MenuTreeRow[],
): Omit<UserPermissionModel, 'user_type' | 'is_system_manager' | 'data_scope'> {
  const menuMap = toMenuMap(menus);
  const actionsByMenu = aggregateAclActions(details);

  const permissions = [...actionsByMenu.entries()]
    .filter(([id]) => menuMap.has(id))
    .map(([id, actions]) => {
      const m = menuMap.get(id)!;
      return {
        menu_id: id,
        name: m.name,
        path: m.path,
        actions: [...actions].sort(),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    user_id: userId,
    username,
    groups,
    menus: buildUserMenuTree(details, menus),
    permissions,
  };
}

/** แคตตาล็อกเมนูทั้งหมด (+ ทุก action) จัดเป็น tree → ให้ admin เลือกตอนตั้งสิทธิ์ */
export function toMenuCatalogTree(
  menus: MenuWithActions[],
): GroupMenuNodeModel[] {
  const nodes = new Map<string, GroupMenuNodeModel>();
  for (const m of menus) {
    nodes.set(m.id, {
      id: m.id,
      parent_id: m.parent_id,
      name: m.name,
      path: m.path,
      icon: m.icon,
      sort_order: sortOrderOf(m),
      granted: true,
      actions: [...m.menu_actions]
        .map((a) => ({
          id: a.id,
          action_code: a.action_code,
          description: a.description,
        }))
        .sort((a, b) => a.action_code.localeCompare(b.action_code)),
      children: [],
    });
  }
  return assembleAndSort(nodes);
}
