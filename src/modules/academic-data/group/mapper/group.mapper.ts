import {
  GroupCourseMemberModel,
  GroupMemberModel,
  GroupMemberRefModel,
  GroupModel,
  GroupWithMembersModel,
} from '../entity/group.model';
import {
  GroupCourseMemberRow,
  GroupFnRow,
  GroupMemberFnRow,
  GroupMemberRow,
  GroupRow,
} from '../select/group.select';

/** user_id → profile_url (function ใน DB ไม่ได้ส่ง profile_url มา) */
export type ProfileUrlMap = Map<string, string | null>;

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

export function toGroupCourseMemberModel(
  row: GroupCourseMemberRow,
): GroupCourseMemberModel {
  const { students, ...user } = row.users;
  return {
    id: row.id,
    user,
    student:
      students && students.is_active
        ? {
            id: students.id,
            student_code: students.student_code,
            name: students.name,
          }
        : null,
    role: row.user_types,
    position: row.position,
  };
}

export function toGroupWithMembersModel(
  row: GroupRow,
  course: GroupMemberRefModel,
  members: GroupCourseMemberRow[],
): GroupWithMembersModel {
  return {
    ...toGroupModel(row),
    course,
    members: members.map(toGroupCourseMemberModel),
  };
}

/** แถวจาก get_group_member_list() → รูปเดียวกับผลของ Prisma แล้วแปลงด้วย mapper เดิม */
export function toGroupMemberModelFromFn(
  row: GroupMemberFnRow,
  profileUrls: ProfileUrlMap,
): GroupMemberModel {
  return toGroupMemberModel({
    id: row.id,
    group_id: row.group_id,
    course_id: row.course_id,
    position: row.position,
    is_active: row.is_active,
    created_by: row.created_by,
    created_at: row.created_at,
    updated_by: row.updated_by,
    updated_at: row.updated_at,
    users: {
      id: row.user_id,
      username: row.username,
      name: row.user_name,
      email: row.user_email,
      profile_url: profileUrls.get(row.user_id) ?? null,
    },
    user_types: {
      id: row.user_type_id,
      code: row.user_type_code,
      name: row.user_type_name,
    },
    courses: {
      id: row.course_id,
      course_code: row.course_code,
      name: row.course_name,
    },
  });
}

/** แถวจาก get_group_list_by_course() / get_group_member_detail() → GroupWithMembersModel */
export function toGroupWithMembersModelFromFn(
  row: GroupFnRow,
  course: GroupMemberRefModel,
  profileUrls: ProfileUrlMap,
): GroupWithMembersModel {
  const { members, ...group } = row;
  return toGroupWithMembersModel(
    group,
    course,
    members.map((member) => ({
      ...member,
      users: {
        ...member.users,
        profile_url: profileUrls.get(member.users.id) ?? null,
      },
    })),
  );
}
