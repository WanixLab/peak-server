import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { EVALUATION_TYPES } from '../../../evaluation/evaluator-assignment/dto/create-evaluator-assignment.dto';

/** ผลลัพธ์ของผู้ถูกประเมิน — ตรงกับตัวกรอง "ผลลัพธ์" หน้า score/view-scores */
export const VIEW_SCORE_RESULT_STATES = [
  'PENDING',
  'PARTIAL',
  'COMPLETED',
  'PASSED',
  'FAILED',
] as const;
export type ViewScoreResultState = (typeof VIEW_SCORE_RESULT_STATES)[number];

/** ตัวกรองชุดเดียวกับตารางหน้า score/view-scores — สรุป/กราฟคิดจากแถวที่ผ่านตัวกรอง */
export class ViewScoreSummaryQueryDto {
  @ApiPropertyOptional({
    description: 'ค้นหาผู้ถูกประเมิน รหัส วิชา หรืองานประเมิน',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  faculty_id?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  course_id?: string;

  @ApiPropertyOptional({ enum: EVALUATION_TYPES })
  @IsOptional()
  @IsIn(EVALUATION_TYPES)
  evaluation_type?: string;

  @ApiPropertyOptional({ enum: ['student', 'group'] })
  @IsOptional()
  @IsIn(['student', 'group'])
  target_type?: string;

  @ApiPropertyOptional({ enum: VIEW_SCORE_RESULT_STATES })
  @IsOptional()
  @IsIn(VIEW_SCORE_RESULT_STATES)
  result_state?: ViewScoreResultState;
}
