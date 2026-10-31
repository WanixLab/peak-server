import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';

/**
 * วิธีรวมคะแนนทุกวงรอบของชุดการประเมิน
 * - SUM: รวมคะแนนดิบ
 * - AVERAGE: เฉลี่ยเปอร์เซ็นต์ของแต่ละรอบ
 * - WEIGHTED: เฉลี่ยเปอร์เซ็นต์ถ่วงน้ำหนักด้วย evaluation_assignments.weight (ไม่ระบุ = 1)
 */
export const SERIES_SCORE_METHODS = ['SUM', 'AVERAGE', 'WEIGHTED'] as const;
export type SeriesScoreMethod = (typeof SERIES_SCORE_METHODS)[number];

export class CreateEvaluationSeriesDto {
  @ApiProperty({ format: 'uuid', description: 'courses.id' })
  @IsUUID()
  course_id!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'semesters.id — ใช้แยกชุดของแต่ละภาคการศึกษา',
  })
  @IsOptional()
  @IsUUID()
  semester_id?: string;

  @ApiProperty({ example: 'TEAM-ROUND', maxLength: 100 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @Matches(/^\s*[A-Za-z0-9_-]+\s*$/, {
    message: 'code may only contain A-Z, 0-9, _ and -',
  })
  code!: string;

  @ApiProperty({ example: 'ประเมินทีม 4 วงรอบ', maxLength: 500 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({
    minimum: 1,
    example: 4,
    description: 'จำนวนวงรอบที่วางแผนไว้ (ไม่ระบุ = ไม่จำกัด)',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  total_rounds?: number;

  @ApiPropertyOptional({ enum: SERIES_SCORE_METHODS, default: 'WEIGHTED' })
  @IsOptional()
  @IsIn(SERIES_SCORE_METHODS)
  score_method?: SeriesScoreMethod;

  @ApiPropertyOptional({
    example: 'ACTIVE',
    default: 'ACTIVE',
    description: 'statuses.code',
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  status_code?: string;
}
