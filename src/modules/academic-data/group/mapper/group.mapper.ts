import { GroupMemberModel, GroupModel } from '../entity/group.model';
import { GroupMemberRow, GroupRow } from '../select/group.select';

export function toGroupModel(row: GroupRow): GroupModel {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    is_active: row.is_active,
    created_by: row.created_by,
    created_at: row.created_at,
    updated_by: row.updated_by,
    updated_at: row.updated_at,
  };
}

export function toGroupMemberModel(row: GroupMemberRow): GroupMemberModel {
  return {
    id: row.id,
    user: row.users,
    role: row.user_types,
    // รายวิชาใช้ course_code เป็น code เพื่อให้รูปแบบ ref เดียวกับ relation อื่น
    course: {
      id: row.courses.id,
      code: row.courses.course_code,
      name: row.courses.name,
    },
    position: row.position,
    is_active: row.is_active,
    created_by: row.created_by,
    created_at: row.created_at,
    updated_by: row.updated_by,
    updated_at: row.updated_at,
  };
}
