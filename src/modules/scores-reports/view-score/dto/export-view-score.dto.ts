import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';
import {
  EXPORT_COLUMN_GROUPS,
  EXPORT_SHEETS,
  type ExportColumnGroup,
  type ExportSheet,
} from '../view-score-export-file';

/** จำนวนผู้ถูกประเมินสูงสุดต่อไฟล์ส่งออก */
export const VIEW_SCORE_EXPORT_MAX_TARGETS = 10000;

/** ผู้ถูกประเมินที่จะส่งออก — แถวที่แสดงอยู่ในตารางหลังกรองแล้ว */
export class ExportViewScoreDto {
  @ApiProperty({
    type: [String],
    format: 'uuid',
    description: 'assignment_targets.id',
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(VIEW_SCORE_EXPORT_MAX_TARGETS)
  @IsUUID('all', { each: true })
  target_ids?: string[];

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'ไม่ส่ง target_ids = ส่งออกตามตัวกรองนี้ (server หาแถวให้)',
  })
  @IsOptional()
  @IsUUID()
  course_id?: string;

  @ApiPropertyOptional({ description: 'รูปแบบการประเมิน (ตัวพิมพ์เล็ก)' })
  @IsOptional()
  @IsString()
  evaluation_type?: string;

  @ApiPropertyOptional({
    description: 'PASSED | FAILED | COMPLETED | PARTIAL | PENDING',
  })
  @IsOptional()
  @IsString()
  result_state?: string;

  @ApiPropertyOptional({
    enum: EXPORT_SHEETS,
    isArray: true,
    description: 'sheet ที่ต้องการ (ไม่ส่ง = ทุก sheet)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @IsIn(EXPORT_SHEETS, { each: true })
  sheets?: ExportSheet[];

  @ApiPropertyOptional({
    enum: EXPORT_COLUMN_GROUPS,
    isArray: true,
    description:
      'กลุ่มคอลัมน์ที่ต้องการ (ไม่ส่ง = ทุกกลุ่ม) — ชื่อผู้ถูกประเมิน/ผู้ประเมินแสดงเสมอ',
  })
  @IsOptional()
  @IsArray()
  @IsIn(EXPORT_COLUMN_GROUPS, { each: true })
  columns?: ExportColumnGroup[];

  @ApiPropertyOptional({
    description: 'ใส่คำตอบรายข้อใน sheet รายผู้ประเมิน (ค่าเริ่มต้น true)',
  })
  @IsOptional()
  @IsBoolean()
  include_answers?: boolean;
}
