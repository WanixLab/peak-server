import { PartialType } from '@nestjs/swagger';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import type { TransformFnParams } from 'class-transformer';
import {
  ArrayUnique,
  ArrayMinSize,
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
import { PaginationQueryDto } from '../../../../common/dto/pagination.dto';

export const FORM_FIELD_TYPES = [
  'text',
  'textarea',
  'number',
  'date',
  'datetime',
  'radio',
  'checkbox',
  'dropdown',
  'yes_no',
  'rating_scale',
  'likert',
  'emoji',
  'star_rating',
  'linear_scale',
] as const;

/** Field types whose answer is one (or, for checkbox, several) of its options. */
export const OPTION_FIELD_TYPES: readonly string[] = [
  'radio',
  'checkbox',
  'dropdown',
  'yes_no',
  'rating_scale',
  'likert',
  'emoji',
];

/** Field types whose answer is a number, so they can use numeric scoring. */
export const NUMERIC_FIELD_TYPES: readonly string[] = [
  'number',
  'star_rating',
  'linear_scale',
];

export const VALIDATION_TYPES = [
  'min_length',
  'max_length',
  'min',
  'max',
  'step',
  'regex',
  'email',
] as const;

export const SCORING_TYPES = ['numeric', 'option', 'manual'] as const;
export const CONDITION_OPERATORS = [
  'equals',
  'not_equals',
  'greater_than',
  'greater_than_or_equal',
  'less_than',
  'less_than_or_equal',
  'contains',
  'not_contains',
  'is_empty',
  'is_not_empty',
] as const;
export const CONDITION_ACTIONS = ['show', 'hide', 'enable', 'disable'] as const;

function parseBooleanQuery({ value }: TransformFnParams): unknown {
  if (value === 'true') return true;
  if (value === 'false') return false;
  return value as unknown;
}

export class ListFormsDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: 'DRAFT' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  status_code?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  department_id?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  form_category_id?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  tag_id?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(parseBooleanQuery)
  @IsBoolean()
  is_template?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(parseBooleanQuery)
  @IsBoolean()
  is_private?: boolean;

  @ApiPropertyOptional({
    description: 'true = แสดงเฉพาะรายการที่เก็บถาวร',
    default: false,
  })
  @IsOptional()
  @Transform(parseBooleanQuery)
  @IsBoolean()
  archived?: boolean;
}

export class CreateCategoryDto {
  @ApiProperty({ maxLength: 500 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;
}

export class UpdateCategoryDto extends PartialType(CreateCategoryDto) {}

export class CreateTagDto extends CreateCategoryDto {}
export class UpdateTagDto extends PartialType(CreateTagDto) {}

export class CreateFormDto {
  @ApiProperty({ example: 'DRAFT' })
  @IsString()
  @IsNotEmpty()
  status_code!: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID()
  department_id?: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID()
  form_category_id?: string | null;

  @ApiProperty({ maxLength: 100 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  code!: string;

  @ApiProperty({ maxLength: 500 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  is_template?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  is_private?: boolean;

  @ApiPropertyOptional({ type: [String], format: 'uuid' })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  tag_ids?: string[];

  @ApiPropertyOptional({
    description: 'ถ้าส่งมา ระบบจะสร้าง draft version แรกพร้อมกับ form',
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  initial_version_name?: string;

  @ApiPropertyOptional({
    description: 'รายละเอียดหรือสรุปการเปลี่ยนแปลงของ draft version แรก',
  })
  @IsOptional()
  @IsString()
  initial_version_description?: string;

  @ApiPropertyOptional({ example: 'DRAFT' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  initial_version_status_code?: string;
}

export class UpdateFormDto extends PartialType(CreateFormDto) {}

export class CloneFormAsTemplateDto {
  @ApiProperty({ format: 'uuid', description: 'Version ต้นฉบับที่จะคัดลอก' })
  @IsUUID()
  source_version_id!: string;

  @ApiProperty({ maxLength: 500 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  is_private?: boolean;
}

export class ReplaceFormTagsDto {
  @ApiProperty({ type: [String], format: 'uuid' })
  @IsArray()
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  tag_ids!: string[];
}

export class CreateVersionDto {
  @ApiProperty({ example: 'DRAFT' })
  @IsString()
  @IsNotEmpty()
  status_code!: string;

  @ApiPropertyOptional({
    minimum: 1,
    description: 'ไม่ส่ง = เลขถัดไปอัตโนมัติ',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version_no?: number;

  @ApiProperty({ maxLength: 500 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'คัดลอก schema จาก version นี้',
  })
  @IsOptional()
  @IsUUID()
  source_version_id?: string;
}

export class UpdateVersionDto extends PartialType(CreateVersionDto) {}

export class PublishVersionDto {
  @ApiProperty({
    example: 'ACTIVE',
    description: 'status ของ version หลัง publish ต้องเป็น ACTIVE',
  })
  @IsString()
  @IsNotEmpty()
  status_code!: string;
}

export class CreateSectionDto {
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

export class UpdateSectionDto extends PartialType(CreateSectionDto) {}

export class CreateFieldDto {
  @ApiProperty({ maxLength: 100 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  field_code!: string;

  @ApiProperty({ enum: FORM_FIELD_TYPES })
  @IsIn(FORM_FIELD_TYPES)
  field_type!: (typeof FORM_FIELD_TYPES)[number];

  @ApiProperty({ maxLength: 500 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  label!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  placeholder?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  default_value?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  is_required?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  is_read_only?: boolean;

  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  sort_order?: number;
}

export class UpdateFieldDto extends PartialType(CreateFieldDto) {}

export class CreateValidationDto {
  @ApiProperty({ enum: VALIDATION_TYPES })
  @IsIn(VALIDATION_TYPES)
  validation_type!: (typeof VALIDATION_TYPES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  value_text?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  value_number?: number;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  error_message?: string;
}

export class UpdateValidationDto extends PartialType(CreateValidationDto) {}

export class UpsertScoringDto {
  @ApiProperty({ enum: SCORING_TYPES })
  @IsIn(SCORING_TYPES)
  scoring_type!: (typeof SCORING_TYPES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  min_score?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  max_score?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  weight?: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  can_use_decimal?: boolean;
}

export class CreateOptionDto {
  @ApiProperty({ maxLength: 100 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  option_code!: string;

  @ApiProperty({ maxLength: 500 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  label!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  value?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  score?: number;

  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  sort_order?: number;
}

export class UpdateOptionDto extends PartialType(CreateOptionDto) {}

export class ReplaceFieldSchemaDto extends CreateFieldDto {
  @ApiPropertyOptional({ type: [CreateOptionDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateOptionDto)
  options?: CreateOptionDto[];

  @ApiPropertyOptional({ type: [CreateValidationDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateValidationDto)
  validations?: CreateValidationDto[];

  @ApiPropertyOptional({ type: UpsertScoringDto, nullable: true })
  @IsOptional()
  @ValidateNested()
  @Type(() => UpsertScoringDto)
  scoring?: UpsertScoringDto | null;
}

export class ReplaceSectionSchemaDto extends CreateSectionDto {
  @ApiProperty({ type: [ReplaceFieldSchemaDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ReplaceFieldSchemaDto)
  fields!: ReplaceFieldSchemaDto[];
}

export class ReplaceVersionSchemaDto {
  @ApiProperty({ maxLength: 500 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ type: [ReplaceSectionSchemaDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ReplaceSectionSchemaDto)
  sections!: ReplaceSectionSchemaDto[];
}

export class CreateConditionDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  target_field_id!: string;

  @ApiProperty({ enum: CONDITION_OPERATORS })
  @IsIn(CONDITION_OPERATORS)
  operator!: (typeof CONDITION_OPERATORS)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  compare_value?: string;

  @ApiProperty({ enum: CONDITION_ACTIONS })
  @IsIn(CONDITION_ACTIONS)
  action_type!: (typeof CONDITION_ACTIONS)[number];

  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  sort_order?: number;
}

export class UpdateConditionDto extends PartialType(CreateConditionDto) {}
