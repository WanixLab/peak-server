import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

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
  @IsDateString({ strict: true })
  start_date!: string;

  @ApiProperty({ type: String, format: 'date', example: '2026-10-31' })
  @IsDateString({ strict: true })
  end_date!: string;
}
