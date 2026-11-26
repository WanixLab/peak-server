import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '../../../../common/dto/pagination.dto';

export class CreateConsentTopicDto {
  @ApiProperty({ example: 'PRIVACY_POLICY', maxLength: 100 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @Matches(/^[A-Z0-9_]+$/, {
    message: 'code ต้องเป็นตัวพิมพ์ใหญ่ ตัวเลข หรือ _ เท่านั้น',
  })
  code!: string;

  @ApiProperty({ example: 'นโยบายความเป็นส่วนตัว', maxLength: 500 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  title!: string;

  @ApiProperty({ description: 'เนื้อหาที่แสดงให้ผู้ใช้อ่านก่อนตอบ' })
  @IsString()
  @IsNotEmpty()
  content!: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  is_required?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  is_published?: boolean;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sort_order?: number;

  @ApiPropertyOptional({
    default: 1,
    description:
      'เวอร์ชันของหัวข้อ — ผู้ใช้ที่ตอบเวอร์ชันอื่นจะถูกขอให้ยืนยันใหม่ ' +
      '(ตอนแก้ไข ถ้าไม่ส่งมา ระบบขึ้นเวอร์ชันให้เองเมื่อชื่อ เนื้อหา หรือความจำเป็นเปลี่ยน)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(9999)
  version?: number;
}

export class UpdateConsentTopicDto extends PartialType(CreateConsentTopicDto) {}

export class ConsentTopicQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ['all', 'published', 'hidden'] })
  @IsOptional()
  @IsIn(['all', 'published', 'hidden'])
  visibility?: 'all' | 'published' | 'hidden';
}

export class ConsentResponseQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'กรองเฉพาะหัวข้อนี้',
  })
  @IsOptional()
  @IsUUID()
  topic_id?: string;

  @ApiPropertyOptional({
    enum: ['all', 'accepted', 'declined', 'outdated'],
    description:
      'outdated = คำตอบล่าสุดเป็นเวอร์ชันเก่า (รอยืนยันเวอร์ชันใหม่)',
  })
  @IsOptional()
  @IsIn(['all', 'accepted', 'declined', 'outdated'])
  answer?: 'all' | 'accepted' | 'declined' | 'outdated';
}

export class ConsentAnswerDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  topic_id!: string;

  @ApiProperty({ description: 'เวอร์ชันของหัวข้อที่ผู้ใช้เห็นตอนตอบ' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version!: number;

  @ApiProperty()
  @IsBoolean()
  is_accepted!: boolean;
}

export class SubmitConsentsDto {
  @ApiProperty({ type: ConsentAnswerDto, isArray: true })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ConsentAnswerDto)
  answers!: ConsentAnswerDto[];
}
