import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsOptional,
  IsUUID,
} from 'class-validator';

export class RemindEvaluatorsDto {
  @ApiPropertyOptional({
    type: [String],
    description:
      'assignment_evaluator_id ที่จะเตือน — ไม่ระบุ = ทุกคนที่ยังส่งไม่ครบ',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(1000)
  @IsUUID('4', { each: true })
  evaluator_ids?: string[];
}

export class ExtendEvaluatorDto {
  @ApiPropertyOptional({
    nullable: true,
    description:
      'วันครบกำหนดใหม่ของผู้ประเมินคนนี้ (ISO) — null = ยกเลิกการขยายเวลา',
  })
  @IsOptional()
  @IsDateString()
  extended_due_at?: string | null;
}
