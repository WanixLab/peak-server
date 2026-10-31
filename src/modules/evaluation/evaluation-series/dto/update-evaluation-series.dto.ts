import { OmitType, PartialType } from '@nestjs/swagger';
import { CreateEvaluationSeriesDto } from './create-evaluation-series.dto';

// ส่งเฉพาะ field ที่อยากแก้ — ย้ายรายวิชาไม่ได้ เพราะงานประเมินในชุดผูกกับรายวิชาเดิม
export class UpdateEvaluationSeriesDto extends PartialType(
  OmitType(CreateEvaluationSeriesDto, ['course_id'] as const),
) {}
