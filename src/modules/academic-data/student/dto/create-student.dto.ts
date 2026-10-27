import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { BUDDHIST_YEAR_FLOOR, MIN_ADMISSION_YEAR } from '../admission-year';

export class CreateStudentDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'บัญชีผู้ใช้ที่ผูกกับนักศึกษา (users.id) — 1 บัญชีผูกได้ 1 นักศึกษา',
  })
  @IsUUID()
  user_id!: string;

  @ApiProperty({
    format: 'uuid',
    description: 'สาขา/ภาควิชาที่นักศึกษาสังกัด (departments.id)',
  })
  @IsUUID()
  department_id!: string;

  @ApiProperty({ example: '67010001', maxLength: 100 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  student_code!: string;

  @ApiProperty({ example: 'สมชาย ใจดี', maxLength: 500 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  name!: string;

  @ApiProperty({
    example: 2026,
    minimum: MIN_ADMISSION_YEAR,
    description: 'ปีที่เข้าศึกษา (ค.ศ.) — ไม่รับปี พ.ศ.',
  })
  @IsInt()
  @Min(MIN_ADMISSION_YEAR)
  @Max(BUDDHIST_YEAR_FLOOR - 1, {
    message: 'admission_year must be a CE year (Buddhist-era year given)',
  })
  admission_year!: number;

  @ApiPropertyOptional({
    example: 'ACTIVE',
    default: 'ACTIVE',
    description: 'statuses.code ของนักศึกษา',
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  status_code?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}
