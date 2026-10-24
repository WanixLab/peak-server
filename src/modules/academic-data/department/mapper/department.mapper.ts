import { DepartmentModel } from '../entity/department.model';
import { DepartmentRow } from '../select/department.select';

// แปลงชื่อ relation ของ prisma (faculties) ให้เป็น faculty ตาม DepartmentModel
export function toDepartmentModel(row: DepartmentRow): DepartmentModel {
  const { faculties, ...rest } = row;
  return {
    ...rest,
    faculty: faculties,
  };
}
