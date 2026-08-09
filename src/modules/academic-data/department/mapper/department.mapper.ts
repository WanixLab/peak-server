import { DepartmentModel } from '../entity/department.model';
import { DepartmentRow } from '../select/department.select';

export function toDepartmentModel(row: DepartmentRow): DepartmentModel {
  return {
    id: row.id,
    faculty: row.faculties,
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
