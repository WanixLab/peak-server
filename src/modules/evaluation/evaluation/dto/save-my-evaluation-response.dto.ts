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

export class SaveMyEvaluationResponseDto {
  @ApiProperty({ type: [ResponseValueInputDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ResponseValueInputDto)
  values!: ResponseValueInputDto[];

  @ApiProperty({ description: 'true = ส่งการประเมิน, false = บันทึกร่าง' })
  @IsBoolean()
  submit!: boolean;
}
