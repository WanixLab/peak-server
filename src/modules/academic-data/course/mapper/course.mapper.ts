import { CourseModel } from '../entity/course.model';
import { CourseRow } from '../select/course.select';

export function toCourseModel(row: CourseRow): CourseModel {
  return {
    id: row.id,
    department: row.departments,
    status: row.statuses,
    course_code: row.course_code,
    name: row.name,
    description: row.description,
    assessment_type: row.assessment_type,
    is_active: row.is_active,
    created_by: row.created_by,
    created_at: row.created_at,
    updated_by: row.updated_by,
    updated_at: row.updated_at,
  };
}
