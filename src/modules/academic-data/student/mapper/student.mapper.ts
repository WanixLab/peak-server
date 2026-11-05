import { StudentModel } from '../entity/student.model';
import { StudentFnRow, StudentRow } from '../select/student.select';

export function toStudentModel(row: StudentRow): StudentModel {
  const { group_members, ...user } = row.users;
  return {
    id: row.id,
    user,
    department: row.departments,
    status: row.statuses,
    groups: group_members.map((member) => ({
      id: member.groups.id,
      name: member.groups.name,
      course: {
        id: member.courses.id,
        code: member.courses.course_code,
        name: member.courses.name,
      },
      role: member.user_types,
      position: member.position,
    })),
    student_code: row.student_code,
    name: row.name,
    admission_year: row.admission_year,
    is_active: row.is_active,
    created_by: row.created_by,
    created_at: row.created_at,
    updated_by: row.updated_by,
    updated_at: row.updated_at,
  };
}

/** แถวจาก function ใน DB → รูปเดียวกับผลของ Prisma แล้วแปลงด้วย mapper เดิม */
export function toStudentModelFromFn(row: StudentFnRow): StudentModel {
  return toStudentModel({
    id: row.id,
    user_id: row.user_id,
    department_id: row.department_id,
    status_id: row.status_id,
    student_code: row.student_code,
    name: row.name,
    admission_year: row.admission_year,
    is_active: row.is_active,
    created_by: row.created_by,
    created_at: row.created_at,
    updated_by: row.updated_by,
    updated_at: row.updated_at,
    departments: {
      id: row.department_id,
      code: row.department_code,
      name: row.department_name,
    },
    statuses: {
      id: row.status_id,
      code: row.status_code,
      name: row.status_name,
    },
    users: row.users,
  });
}
