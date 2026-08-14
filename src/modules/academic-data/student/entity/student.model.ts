import { ApiProperty } from '@nestjs/swagger';
import { PagedResult } from '../../../../common/dto/pagination.dto';

// อ้างอิงแบบย่อ — แนบไว้ในผลลัพธ์ของนักศึกษา (module นี้ไม่ผูกกับ module อื่นโดยตรง)
export class StudentRefModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;
}

// บัญชีผู้ใช้ที่ผูกกับนักศึกษาคนนี้ (1:1 กับหมวด Members)
export class StudentUserRefModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  username!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  email!: string;
}

export class StudentModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ type: StudentUserRefModel })
  user!: StudentUserRefModel;

  @ApiProperty({ type: StudentRefModel })
  department!: StudentRefModel;

  @ApiProperty({ type: StudentRefModel })
  status!: StudentRefModel;

  @ApiProperty()
  student_code!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ description: 'ปีที่เข้าศึกษา (พ.ศ.)' })
  admission_year!: number;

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

export class PagedStudentModel extends PagedResult(StudentModel) {}
