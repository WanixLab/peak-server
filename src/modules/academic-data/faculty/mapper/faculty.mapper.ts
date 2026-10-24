import { FacultyWithDepartmentsModel } from '../entity/faculty-with-departments.model';
import { FacultyModel } from '../entity/faculty.model';
import {
  FacultyRow,
  FacultyWithDepartmentsRow,
} from '../select/faculty.select';

export function toFacultyModel(row: FacultyRow): FacultyModel {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description,
    is_active: row.is_active,
    created_by: row.created_by,
    created_at: row.created_at,
    updated_by: row.updated_by,
    updated_at: row.updated_at,
  };
}

// คณะที่ยังไม่มีภาควิชาส่ง departments เป็น null (ไม่ใช่ array ว่าง)
export function toFacultyWithDepartmentsModel(
  row: FacultyWithDepartmentsRow,
): FacultyWithDepartmentsModel {
  const { departments, ...faculty } = row;
  return {
    ...toFacultyModel(faculty),
    departments: departments.length ? departments.map(toFacultyModel) : null,
  };
}
