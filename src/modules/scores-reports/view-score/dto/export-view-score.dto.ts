import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsUUID,
} from 'class-validator';
import {
  EXPORT_COLUMN_GROUPS,
  EXPORT_SHEETS,
  type ExportColumnGroup,
  type ExportSheet,
} from '../view-score-export-file';
import { WithExportFileOptions } from './export-file-options.dto';
import { ViewScoreSummaryQueryDto } from './view-score-summary-query.dto';

/** จำนวนผู้ถูกประเมินสูงสุดต่อไฟล์ส่งออก */
export const VIEW_SCORE_EXPORT_MAX_TARGETS = 10000;

/** ผู้ถูกประเมินที่จะส่งออก — ระบุ target_ids หรือตัวกรองชุดเดียวกับตาราง (server หาแถวให้) */
export class ExportViewScoreDto extends WithExportFileOptions(
  ViewScoreSummaryQueryDto,
) {
  @ApiPropertyOptional({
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
    enum: EXPORT_SHEETS,
    isArray: true,
    description: 'ส่วนของรายงาน / sheet ที่ต้องการ (ไม่ส่ง = ทุกส่วน)',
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
