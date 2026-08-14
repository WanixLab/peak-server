import { StudentModel } from '../entity/student.model';
import { StudentRow } from '../select/student.select';

export function toStudentModel(row: StudentRow): StudentModel {
  return {
    id: row.id,
    user: row.users,
    department: row.departments,
    status: row.statuses,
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
