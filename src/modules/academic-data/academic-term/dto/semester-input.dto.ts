import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';

// วันที่แบบ date-only (YYYY-MM-DD) ตาม contract — ปฏิเสธ timestamp / timezone
// regex บังคับรูปแบบ ส่วน IsDateString strict ตรวจว่าเป็นวันที่มีอยู่จริง (กัน 2026-02-30)
// เมื่อรูปแบบเดียวกันหมดแล้ว การเทียบ string จึงเท่ากับการเทียบวันที่
const IsDateOnly = () =>
  applyDecorators(
    Matches(/^\d{4}-\d{2}-\d{2}$/, {
      message: '$property must be a date in YYYY-MM-DD format',
    }),
    IsDateString(
      { strict: true },
      { message: '$property must be a valid calendar date' },
    ),
  );

// ภาคเรียน 1 รายการในฟอร์มปีการศึกษา (หน้าบ้านบันทึกปี + ภาคเรียนพร้อมกันเป็นชุดเดียว)
export class SemesterInputDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'id ของภาคเรียนเดิม (ใช้ตอนแก้ไขเท่านั้น) — ไม่ส่ง = เพิ่มภาคเรียนใหม่',
  })
  @IsOptional()
  @IsUUID()
  id?: string;

  @ApiProperty({ example: 'ภาคเรียนที่ 1', maxLength: 500 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  name!: string;

  @ApiProperty({ type: String, format: 'date', example: '2026-06-01' })
  @IsDateOnly()
  start_date!: string;

  @ApiProperty({ type: String, format: 'date', example: '2026-10-31' })
  @IsDateOnly()
  end_date!: string;
}
