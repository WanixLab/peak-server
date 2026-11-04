import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { ViewScoreSummaryQueryDto } from './view-score-summary-query.dto';

export const VIEW_SCORE_SORT_FIELDS = [
  'target',
  'course',
  'evaluationType',
  'progress',
  'score',
  'resultState',
] as const;

/** ตารางหน้า score/view-scores — ตัวกรองชุดเดียวกับตัวเลขสรุป + แบ่งหน้า/เรียง */
export class ViewScoreResultsQueryDto extends ViewScoreSummaryQueryDto {
  @ApiPropertyOptional({ default: 0, description: 'หน้า (เริ่มที่ 0)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  page: number = 0;

  @ApiPropertyOptional({ default: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  page_size: number = 10;

  @ApiPropertyOptional({ enum: VIEW_SCORE_SORT_FIELDS })
  @IsOptional()
  @IsString()
  @IsIn(VIEW_SCORE_SORT_FIELDS)
  sort_field?: (typeof VIEW_SCORE_SORT_FIELDS)[number];

  @ApiPropertyOptional({ enum: ['asc', 'desc'] })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  sort_dir?: 'asc' | 'desc';
}
