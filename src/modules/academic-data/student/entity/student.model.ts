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

export class StudentGroupRoleModel {
  @ApiProperty({ example: 'MEMBER' })
  code!: string;

  @ApiProperty({ example: 'สมาชิกกลุ่ม' })
  name!: string;
}

// กลุ่มที่นักศึกษาสังกัด 1 รายการต่อ 1 รายวิชา (กลุ่มเดียวกันอาจอยู่หลายวิชา)
export class StudentGroupModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({
    type: StudentRefModel,
    description: 'รายวิชา (code = course_code)',
  })
  course!: StudentRefModel;

  @ApiProperty({ type: StudentGroupRoleModel, description: 'บทบาทในกลุ่ม' })
  role!: StudentGroupRoleModel;

  @ApiProperty({ type: String, nullable: true })
  position!: string | null;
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

  @ApiProperty({
    type: [StudentGroupModel],
    description: 'กลุ่มที่สังกัดในแต่ละรายวิชา — array ว่าง = ยังไม่มีกลุ่ม',
  })
  groups!: StudentGroupModel[];

  @ApiProperty()
  student_code!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ description: 'ปีที่เข้าศึกษา (ค.ศ.)' })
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

export class StudentSummaryModel {
  @ApiProperty() total!: number;
  @ApiProperty({ description: 'จำนวนสาขาที่มีนักศึกษา' }) departments!: number;
  @ApiProperty() grouped!: number;
  @ApiProperty() ungrouped!: number;
}

export class StudentFilterOptionsModel {
  @ApiProperty({ description: 'สาขาที่มีนักศึกษา [{ id, name }]' })
  departments!: { id: string; name: string }[];
  @ApiProperty({ type: [Number] }) admission_years!: number[];
}

export class PagedStudentModel extends PagedResult(StudentModel) {
  @ApiProperty({ type: StudentSummaryModel }) summary!: StudentSummaryModel;
  @ApiProperty({ type: StudentFilterOptionsModel })
  filter_options!: StudentFilterOptionsModel;
}
