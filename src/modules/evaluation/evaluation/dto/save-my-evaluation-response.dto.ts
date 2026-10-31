import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  ValidateNested,
} from 'class-validator';

/** คำตอบของช่อง 1 ช่อง — ส่งเฉพาะค่าที่ตรงกับชนิดของช่องนั้น */
export class ResponseValueInputDto {
  @ApiProperty({ format: 'uuid', description: 'form_fields.id' })
  @IsUUID()
  field_id!: string;

  @ApiPropertyOptional({
    description: 'ข้อความ / วันที่ (text, textarea, date, datetime)',
  })
  @IsOptional()
  @IsString()
  value_text?: string;

  @ApiPropertyOptional({ description: 'ตัวเลข (number)' })
  @IsOptional()
  @IsNumber()
  value_number?: number;

  @ApiPropertyOptional({ description: 'ใช่ / ไม่ใช่ (yes_no)' })
  @IsOptional()
  @IsBoolean()
  value_boolean?: boolean;

  @ApiPropertyOptional({
    type: [String],
    format: 'uuid',
    description:
      'ตัวเลือกที่เลือก (radio, dropdown, checkbox) — form_field_options.id',
  })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID('all', { each: true })
  option_ids?: string[];
}

/** ระดับที่ผู้ประเมินเลือกให้เกณฑ์ 1 ข้อ (rubric แบบ LEVEL) */
export class LevelScoreInputDto {
  @ApiProperty({ format: 'uuid', description: 'rubric_criteria.id' })
  @IsUUID()
  rubric_criteria_id!: string;

  @ApiProperty({ format: 'uuid', description: 'rubric_levels.id' })
  @IsUUID()
  rubric_level_id!: string;
}

export class SaveMyEvaluationResponseDto {
  @ApiProperty({ type: [ResponseValueInputDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ResponseValueInputDto)
  values!: ResponseValueInputDto[];

  @ApiPropertyOptional({
    type: [LevelScoreInputDto],
    description:
      'ระดับที่เลือกของเกณฑ์แบบ LEVEL — ไม่ส่ง = ใช้ระดับที่บันทึกไว้ครั้งก่อน, ส่งการประเมินต้องเลือกครบทุกเกณฑ์',
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => LevelScoreInputDto)
  level_scores?: LevelScoreInputDto[];

  @ApiProperty({ description: 'true = ส่งการประเมิน, false = บันทึกร่าง' })
  @IsBoolean()
  submit!: boolean;
}
