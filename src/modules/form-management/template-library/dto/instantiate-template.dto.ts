import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class InstantiateTemplateDto {
  @ApiProperty({ example: 'DRAFT', description: 'status ของ form ใหม่' })
  @IsString()
  @IsNotEmpty()
  status_code!: string;

  @ApiProperty({
    example: 'DRAFT',
    description: 'status ของ draft version ใหม่',
  })
  @IsString()
  @IsNotEmpty()
  version_status_code!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'ไม่ส่ง = version ล่าสุดของ template',
  })
  @IsOptional()
  @IsUUID()
  source_version_id?: string;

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

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  version_name?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  is_private?: boolean;

  @ApiPropertyOptional({
    type: [String],
    format: 'uuid',
    description: 'ไม่ส่ง = คัดลอก tag จาก template',
  })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  tag_ids?: string[];
}
