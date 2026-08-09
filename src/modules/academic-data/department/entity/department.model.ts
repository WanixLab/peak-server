import { ApiProperty } from '@nestjs/swagger';
import { PagedResult } from '../../../../common/dto/pagination.dto';

// อ้างอิงคณะแบบย่อ — แนบไว้ในผลลัพธ์ของภาควิชา (module นี้ไม่ผูกกับ faculty module โดยตรง)
export class FacultyRefModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;
}

export class DepartmentModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ type: FacultyRefModel })
  faculty!: FacultyRefModel;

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

export class PagedDepartmentModel extends PagedResult(DepartmentModel) {}
