import { ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { IsInt, IsOptional, Min } from 'class-validator';
import { CreateEvaluationSeriesDto } from './create-evaluation-series.dto';

// ส่งเฉพาะ field ที่อยากแก้ — ย้ายรายวิชาไม่ได้ เพราะงานประเมินในชุดผูกกับรายวิชาเดิม
export class UpdateEvaluationSeriesDto extends PartialType(
  OmitType(CreateEvaluationSeriesDto, ['course_id', 'total_rounds'] as const),
) {
  @ApiPropertyOptional({
    type: Number,
    minimum: 1,
    nullable: true,
    description: 'จำนวนครั้งที่วางแผนไว้ (null = ไม่จำกัด)',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  total_rounds?: number | null;
}
