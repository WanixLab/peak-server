import { ApiProperty } from '@nestjs/swagger';

// ยอดนับต่อภาควิชา — ใช้แสดงตัวเลขในต้นไม้โครงสร้างองค์กร (คณะ → ภาควิชา)
export class DepartmentCountModel {
  @ApiProperty({ format: 'uuid' })
  department_id!: string;

  @ApiProperty({ description: 'นักศึกษาที่ active ในภาควิชานี้' })
  student_count!: number;

  @ApiProperty({ description: 'รายวิชาที่ active ในภาควิชานี้' })
  course_count!: number;
}

/** GET /faculties/with-departments/summary — ยอดนับของต้นไม้โครงสร้างองค์กร */
export class OrganizationSummaryModel {
  @ApiProperty({
    description: 'นักศึกษาที่ active และสังกัดภาควิชาที่ active ทั้งหมด',
  })
  total_students!: number;

  @ApiProperty({
    description: 'รายวิชาที่ active และสังกัดภาควิชาที่ active ทั้งหมด',
  })
  total_courses!: number;

  @ApiProperty({ type: DepartmentCountModel, isArray: true })
  departments!: DepartmentCountModel[];
}
