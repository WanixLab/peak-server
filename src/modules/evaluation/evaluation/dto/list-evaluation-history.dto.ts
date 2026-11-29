import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsISO8601, IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../../../common/dto/pagination.dto';
import { EVALUATION_TYPES } from '../../evaluator-assignment/dto/create-evaluator-assignment.dto';

export const HISTORY_SORT_FIELDS = [
  'submitted_at',
  'assignment_title',
  'evaluator',
  'evaluation_type',
] as const;
export type HistorySortField = (typeof HISTORY_SORT_FIELDS)[number];

export class ListEvaluationHistoryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: EVALUATION_TYPES })
  @IsOptional()
  @IsIn(EVALUATION_TYPES)
  evaluation_type?: string;

  @ApiPropertyOptional({ description: 'ส่งตั้งแต่วันที่ (ISO 8601)' })
  @IsOptional()
  @IsISO8601()
  from?: string;

  @ApiPropertyOptional({ description: 'ส่งถึงวันที่ (ISO 8601)' })
  @IsOptional()
  @IsISO8601()
  to?: string;

  @ApiPropertyOptional({
    enum: HISTORY_SORT_FIELDS,
    description: 'คอลัมน์ที่ใช้เรียง (ค่าเริ่มต้น submitted_at)',
  })
  @IsOptional()
  @IsIn(HISTORY_SORT_FIELDS)
  sort_by?: HistorySortField;

  @ApiPropertyOptional({ enum: ['asc', 'desc'] })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  sort_order?: 'asc' | 'desc';

  @ApiPropertyOptional({
    enum: ['mine', 'all'],
    default: 'mine',
    description:
      'mine = เฉพาะงานที่ตัวเองเป็นผู้ประเมิน (ค่าเริ่มต้น), all = งานของทุกคน (ใช้ได้เฉพาะ ADMIN / SYSTEM_MANAGER — ผู้ใช้อื่นจะถูกบังคับเป็น mine)',
  })
  @IsOptional()
  @IsIn(['mine', 'all'])
  scope?: 'mine' | 'all';
}
