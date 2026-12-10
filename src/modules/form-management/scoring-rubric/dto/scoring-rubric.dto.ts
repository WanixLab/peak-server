import { PartialType } from '@nestjs/swagger';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export const RUBRIC_FORMULA_TYPES = [
  'sum',
  'average',
  'weighted_sum',
  'weighted_average',
] as const;

/**
 * Where a rubric's criteria take their score from. Fixed per rubric:
 * FIELD = the answer of the mapped scored field, LEVEL = the rubric level the
 * evaluator picks.
 */
export const RUBRIC_SCORING_MODES = ['FIELD', 'LEVEL'] as const;
export type RubricScoringMode = (typeof RUBRIC_SCORING_MODES)[number];

export const RUBRIC_LEVEL_TEMPLATE_CODES = [
  'five_level',
  'three_level',
] as const;

export class CreateRubricDto {
  @ApiProperty({ example: 'DRAFT' })
  @IsString()
  @IsNotEmpty()
  status_code!: string;

  @ApiProperty({ maxLength: 500 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ enum: RUBRIC_FORMULA_TYPES })
  @IsIn(RUBRIC_FORMULA_TYPES)
  formula_type!: (typeof RUBRIC_FORMULA_TYPES)[number];

  @ApiProperty({
    enum: RUBRIC_SCORING_MODES,
    description:
      'FIELD = score from the mapped field answer, LEVEL = evaluator picks a rubric level. Locked once the rubric has criteria.',
  })
  @IsIn(RUBRIC_SCORING_MODES)
  scoring_mode!: RubricScoringMode;

  @ApiPropertyOptional({
    minimum: 0,
    maximum: 100,
    example: 60,
    nullable: true,
    description:
      'เกณฑ์ผ่านเป็นร้อยละ (0–100) — ผ่านเมื่อ score_percent >= pass_threshold ส่ง null เพื่อเอาเกณฑ์ผ่านออก',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  pass_threshold?: number | null;
}

export class UpdateRubricDto extends PartialType(CreateRubricDto) {}

export class CreateCriterionDto {
  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description:
      'Scored field used as the raw score source. Null means the evaluator selects a rubric level.',
  })
  @IsOptional()
  @IsUUID()
  field_id?: string | null;

  @ApiProperty({ maxLength: 500 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  label!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({
    minimum: 0,
    maximum: 100,
    description:
      'The only weight applied when calculating this rubric criterion. Field scoring weight is legacy and never read.',
  })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  weight!: number;

  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  sort_order?: number;

  @ApiPropertyOptional({
    enum: RUBRIC_LEVEL_TEMPLATE_CODES,
    description:
      'Optional level template applied atomically when creating a rubric-level criterion.',
  })
  @IsOptional()
  @IsIn(RUBRIC_LEVEL_TEMPLATE_CODES)
  level_template_code?: (typeof RUBRIC_LEVEL_TEMPLATE_CODES)[number];
}

export class UpdateCriterionDto extends PartialType(CreateCriterionDto) {}

export class FieldOptionScoreDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  id!: string;

  @ApiProperty()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  score!: number;
}

/**
 * Score settings of the field a criterion is linked to. They are still stored
 * on form_field_scoring / form_field_options, but the rubric is where they are
 * edited.
 */
export class UpdateCriterionFieldScoringDto {
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  min_score?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  max_score?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  can_use_decimal?: boolean;

  @ApiPropertyOptional({ type: [FieldOptionScoreDto] })
  @IsOptional()
  @IsArray()
  @ArrayUnique((item: FieldOptionScoreDto) => item.id)
  @ValidateNested({ each: true })
  @Type(() => FieldOptionScoreDto)
  options?: FieldOptionScoreDto[];
}

export class CreateLevelDto {
  @ApiProperty({ minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  level_no!: number;

  @ApiProperty()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  score!: number;

  @ApiProperty({ maxLength: 500 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  label!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  sort_order?: number;
}

export class UpdateLevelDto extends PartialType(CreateLevelDto) {}

export class ApplyRubricLevelTemplateDto {
  @ApiProperty({ enum: RUBRIC_LEVEL_TEMPLATE_CODES })
  @IsIn(RUBRIC_LEVEL_TEMPLATE_CODES)
  template_code!: (typeof RUBRIC_LEVEL_TEMPLATE_CODES)[number];
}
