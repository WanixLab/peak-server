import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { CreateStudentDto } from './create-student.dto';

/** สร้างบัญชีผู้ใช้ประเภท STUDENT ใหม่ พร้อมผูกเป็นนักศึกษาในครั้งเดียว */
export class CreateStudentWithAccountDto extends OmitType(CreateStudentDto, [
  'user_id',
] as const) {
  @ApiProperty({ example: '67010001', maxLength: 255 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  username!: string;

  @ApiProperty({ example: '67010001@go.buu.ac.th', maxLength: 255 })
  @IsEmail()
  @MaxLength(255)
  email!: string;

  @ApiProperty({
    example: 'P@ssw0rd!',
    minLength: 8,
    description: 'รหัสผ่านเริ่มต้น — ผู้ใช้ต้องเปลี่ยนตอนเข้าสู่ระบบครั้งแรก',
  })
  @IsString()
  @MinLength(8)
  password!: string;

  @ApiPropertyOptional({
    maxLength: 500,
    description:
      'ชื่อที่แสดงของบัญชี (users.name) — ไม่ส่งมาใช้ name ของนักศึกษา',
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  user_name?: string;

  @ApiPropertyOptional({
    example: 'ACTIVE',
    default: 'ACTIVE',
    description:
      'statuses.code ของบัญชีผู้ใช้ (แยกจาก status_code ของนักศึกษา)',
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  user_status_code?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  profile_url?: string;
}
