import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';

/** รูปแบบการประเมินของรายวิชา — ตรงกับตัวเลือกในหน้าเพิ่ม/แก้ไขวิชาฝั่ง client */
export const COURSE_ASSESSMENT_TYPES = ['individual', 'group', 'both'] as const;
export type CourseAssessmentType = (typeof COURSE_ASSESSMENT_TYPES)[number];

export class CreateCourseDto {
  @ApiProperty({
    format: 'uuid',
    description: 'สาขา/ภาควิชาที่รับผิดชอบรายวิชา (departments.id)',
  })
  @IsUUID()
  department_id!: string;

  @ApiProperty({ example: 'CS101', maxLength: 100 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @Matches(/^\s*[A-Za-z0-9-]+\s*$/, {
    message: 'course_code may only contain A-Z, 0-9 and -',
  })
  course_code!: string;

  @ApiProperty({ example: 'การเขียนโปรแกรมคอมพิวเตอร์', maxLength: 500 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  /** ไม่ใช้กำหนดสิทธิ์จัดกลุ่มแล้ว (ทุกวิชาจัดกลุ่มได้) — เก็บไว้เพื่อข้อมูลเดิม ค่าเริ่มต้น both */
  @ApiPropertyOptional({
    enum: COURSE_ASSESSMENT_TYPES,
    example: 'both',
    deprecated: true,
  })
  @IsOptional()
  @IsIn(COURSE_ASSESSMENT_TYPES)
  assessment_type?: CourseAssessmentType;

  @ApiProperty({
    example: 'ACTIVE',
    description: 'statuses.code — ACTIVE = เผยแพร่, DRAFT = ฉบับร่าง',
  })
  @IsString()
  @IsNotEmpty()
  status_code!: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}
