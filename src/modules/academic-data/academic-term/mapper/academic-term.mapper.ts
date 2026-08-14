import { AcademicTermModel } from '../entity/academic-term.model';
import { AcademicTermRow } from '../select/academic-term.select';

export function toAcademicTermModel(row: AcademicTermRow): AcademicTermModel {
  return {
    id: row.id,
    year: row.year,
    semesters: row.semesters,
    is_active: row.is_active,
    created_by: row.created_by,
    created_at: row.created_at,
    updated_by: row.updated_by,
    updated_at: row.updated_at,
  };
}
