import { ApiPropertyOptional, PickType } from '@nestjs/swagger';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  Matches,
} from 'class-validator';
import {
  MY_EXPORT_SECTIONS,
  MY_EXPORT_SELF,
  type MyExportSection,
} from '../my-score-export-file';
import { WithExportFileOptions } from './export-file-options.dto';
import { ViewScoreSummaryQueryDto } from './view-score-summary-query.dto';

/** ส่งออกผลของผู้ใช้ที่ login — ขอบเขตเป็นของตัวเองเสมอ ตัวกรองทำได้แค่ลดจำนวน */
export class ExportMyScoreDto extends WithExportFileOptions(
  PickType(ViewScoreSummaryQueryDto, [
    'search',
    'course_id',
    'evaluation_type',
    'result_state',
  ] as const),
) {
  @ApiPropertyOptional({
    description: `ผลของใคร: "${MY_EXPORT_SELF}" = ตัวฉัน, groups.id = ทีมนั้น (ไม่ส่ง = ตัวฉันและทุกทีม)`,
  })
  @IsOptional()
  @Matches(new RegExp(`^(${MY_EXPORT_SELF}|[0-9a-f-]{36})$`, 'i'))
  target?: string;

  @ApiPropertyOptional({
    enum: MY_EXPORT_SECTIONS,
    isArray: true,
    description: 'ส่วนของรายงาน (ไม่ส่ง = ทุกส่วน)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @IsIn(MY_EXPORT_SECTIONS, { each: true })
  sections?: MyExportSection[];

  @ApiPropertyOptional({
    description: 'ใส่คำตอบรายข้อในส่วนรายผู้ประเมิน (ค่าเริ่มต้น false)',
  })
  @IsOptional()
  @IsBoolean()
  include_answers?: boolean;
}
