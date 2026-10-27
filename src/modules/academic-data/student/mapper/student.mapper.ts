import { StudentModel } from '../entity/student.model';
import { StudentRow } from '../select/student.select';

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
