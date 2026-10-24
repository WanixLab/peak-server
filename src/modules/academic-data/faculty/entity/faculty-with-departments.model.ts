import { ApiProperty } from '@nestjs/swagger';
import { FacultyModel } from './faculty.model';

// ภาควิชา/สาขาที่ซ้อนอยู่ใต้คณะ — ไม่ต้องแนบคณะซ้ำเพราะอยู่ใต้คณะนั้นอยู่แล้ว
export class FacultyDepartmentModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ nullable: true })
  description!: string | null;

  @ApiProperty()
  is_active!: boolean;

  @ApiProperty()
  created_by!: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  created_at!: Date | null;

  @ApiProperty({ nullable: true })
  updated_by!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  updated_at!: Date | null;
}

/** GET /faculties/with-departments — คณะ 1 รายการพร้อมภาควิชา/สาขาที่สังกัด */
export class FacultyWithDepartmentsModel extends FacultyModel {
  @ApiProperty({
    type: FacultyDepartmentModel,
    isArray: true,
    nullable: true,
    description:
      'ภาควิชา/สาขาที่ active ของคณะนี้ — null เมื่อคณะยังไม่มีภาควิชา',
  })
  departments!: FacultyDepartmentModel[] | null;
}
