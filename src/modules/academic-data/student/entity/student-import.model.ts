import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class StudentImportErrorModel {
  @ApiProperty({ example: 'DEPARTMENT_NOT_FOUND' })
  code!: string;

  @ApiProperty({ example: 'ไม่พบรหัสสาขา “XYZ” ในระบบ' })
  message!: string;
}

export class StudentImportTeamModel {
  @ApiProperty()
  name!: string;

  @ApiProperty({ description: 'courses.course_code' })
  course_code!: string;

  @ApiProperty({ enum: ['LEADER', 'MEMBER'] })
  role_code!: string;

  @ApiProperty({ type: String, nullable: true })
  position!: string | null;

  @ApiProperty({
    description: 'true = ยังไม่มีทีมชื่อนี้ในวิชา จะสร้างใหม่ตอนนำเข้า',
  })
  is_new!: boolean;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'groups.id (ทีมเดิม หรือทีมที่สร้างแล้ว)',
  })
  group_id?: string;
}

export class StudentImportRowResultModel {
  @ApiProperty()
  row_number!: number;

  @ApiProperty()
  student_code!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({
    enum: ['valid', 'invalid', 'created', 'failed'],
    description:
      'validate: valid | invalid — import: created | invalid (ตรวจไม่ผ่าน) | failed (บันทึกไม่สำเร็จ)',
  })
  status!: 'valid' | 'invalid' | 'created' | 'failed';

  @ApiProperty({ type: [StudentImportErrorModel] })
  errors!: StudentImportErrorModel[];

  @ApiProperty({
    type: [StudentImportTeamModel],
    description:
      'ทีมที่จะเพิ่ม/เพิ่มแล้ว — array ว่างเมื่อแถวนั้นไม่ได้กรอกทีม',
  })
  teams!: StudentImportTeamModel[];

  @ApiPropertyOptional({ format: 'uuid', description: 'เฉพาะแถวที่ created' })
  student_id?: string;

  @ApiPropertyOptional({ description: 'เฉพาะแถวที่ created' })
  username?: string;

  @ApiPropertyOptional({
    description:
      'รหัสผ่านชั่วคราวของบัญชีใหม่ — ส่งกลับครั้งเดียว ไม่เก็บเป็นข้อความในระบบ',
  })
  temporary_password?: string;
}

export class StudentImportResultModel {
  @ApiProperty()
  total!: number;

  @ApiProperty({
    description: 'validate: แถวที่ผ่าน — import: แถวที่บันทึกแล้ว',
  })
  succeeded!: number;

  @ApiProperty()
  failed!: number;

  @ApiProperty({ type: [StudentImportRowResultModel] })
  rows!: StudentImportRowResultModel[];
}
