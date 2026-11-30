import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

/** ประเภทการประเมิน — ตรงกับ EvalType ฝั่ง client */
export const EVALUATION_TYPES = [
  'self',
  'peer',
  'advisor',
  'committee',
] as const;
export type EvaluationType = (typeof EVALUATION_TYPES)[number];

/**
 * ผู้ถูกประเมิน (assignment_targets.target_type): นิสิตรายคน ทั้งกลุ่ม
 * หรือผู้ใช้ในรายวิชาที่ไม่ใช่นิสิต (user)
 */
export const TARGET_TYPES = ['student', 'group', 'user'] as const;
export type TargetType = (typeof TARGET_TYPES)[number];

export class AssignmentTargetInputDto {
  @ApiProperty({ enum: TARGET_TYPES })
  @IsIn(TARGET_TYPES)
  type!: TargetType;

  @ApiProperty({
    format: 'uuid',
    description: 'students.id, groups.id หรือ users.id',
  })
  @IsUUID()
  id!: string;
}

/** ผู้ประเมิน 1 คนกับหัวข้อ (rubric_criteria) ที่รับผิดชอบ — ห้ามซ้ำกับคนอื่น */
export class TopicSplitInputDto {
  @ApiProperty({ format: 'uuid', description: 'users.id ของผู้ประเมิน' })
  @IsUUID()
  evaluator_user_id!: string;

  @ApiProperty({ type: [String], format: 'uuid' })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  rubric_criteria_ids!: string[];
}

export class CreateEvaluatorAssignmentDto {
  @ApiProperty({ maxLength: 500 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  title!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ enum: EVALUATION_TYPES })
  @IsIn(EVALUATION_TYPES)
  evaluation_type!: EvaluationType;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  course_id!: string;

  @ApiProperty({
    format: 'uuid',
    description: 'form_versions.id ที่เผยแพร่แล้ว',
  })
  @IsUUID()
  form_version_id!: string;

  @ApiProperty({
    format: 'uuid',
    description: 'rubrics.id ของ form version นี้',
  })
  @IsUUID()
  rubric_id!: string;

  @ApiProperty({ type: [String], format: 'uuid', description: 'users.id' })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  evaluator_user_ids!: string[];

  @ApiProperty({ type: [AssignmentTargetInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => AssignmentTargetInputDto)
  targets!: AssignmentTargetInputDto[];

  @ApiPropertyOptional({
    type: [TopicSplitInputDto],
    description:
      'ส่งเมื่อแบ่งหัวข้อระหว่างผู้ประเมิน — ต้องครอบคลุมทุกหัวข้อของเกณฑ์',
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TopicSplitInputDto)
  topic_split?: TopicSplitInputDto[];

  @ApiProperty({ type: String, format: 'date-time' })
  @IsDateString()
  start_at!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  @IsDateString()
  due_at!: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  is_anonymous?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  can_resubmit?: boolean;

  @ApiPropertyOptional({
    default: 1,
    minimum: 1,
    description:
      'จำนวนครั้งที่ส่งได้ทั้งหมด (รวมครั้งแรก) — ต้อง ≥ 2 เมื่อ can_resubmit',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  max_attempts?: number;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description:
      'evaluation_series.id เมื่องานนี้เป็นวงรอบหนึ่งของชุดการประเมิน (ต้องเป็นรายวิชาเดียวกัน) — ' +
      'ตอนแก้ไข: ไม่ส่ง = คงค่าเดิม, null = นำออกจากชุด',
  })
  @IsOptional()
  @IsUUID()
  series_id?: string | null;

  @ApiPropertyOptional({
    minimum: 1,
    nullable: true,
    description: 'วงรอบที่ (ต้องส่งคู่กับ series_id และห้ามซ้ำในชุดเดียวกัน)',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  round_no?: number | null;

  @ApiPropertyOptional({
    minimum: 0,
    nullable: true,
    description: 'น้ำหนักของวงรอบนี้ในคะแนนรวมของชุด (ไม่ระบุ = 1)',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  weight?: number | null;
}
