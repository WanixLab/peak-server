import { UserModel } from '../entity/user.model';
import { UserRow } from '../select/user.select';

// แปลงชื่อ relation ของ prisma (statuses/user_types/departments)
// ให้เป็น status/user_type/department ตาม UserModel
export function toUserModel(row: UserRow): UserModel {
  const { statuses, user_types, departments, ...rest } = row;
  return {
    ...rest,
    status: statuses,
    user_type: user_types,
    department: departments,
  };
}
