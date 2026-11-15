import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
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

export class CreateScoreAppealDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  assignment_target_id!: string;

  @ApiProperty({ minLength: 5, maxLength: 2000 })
  @IsString()
  @MinLength(5)
  @MaxLength(2000)
  reason!: string;
}

export const APPEAL_STATUS = ['PENDING', 'ACCEPTED', 'REJECTED'] as const;
export type AppealStatus = (typeof APPEAL_STATUS)[number];

export class RespondScoreAppealDto {
  @ApiProperty({ enum: ['ACCEPTED', 'REJECTED'] })
  @IsIn(['ACCEPTED', 'REJECTED'])
  status!: 'ACCEPTED' | 'REJECTED';

  @ApiProperty({ minLength: 1, maxLength: 2000 })
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  response!: string;
}
