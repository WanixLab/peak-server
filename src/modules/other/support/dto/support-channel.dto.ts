import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PaginationQueryDto } from '../../../../common/dto/pagination.dto';

export const SUPPORT_CHANNEL_TYPES = ['EMAIL', 'PHONE', 'LINK'] as const;
export type SupportChannelType = (typeof SUPPORT_CHANNEL_TYPES)[number];

const Trim = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );

export class CreateSupportChannelDto {
  @ApiProperty({ enum: SUPPORT_CHANNEL_TYPES })
  @IsIn(SUPPORT_CHANNEL_TYPES)
  type!: SupportChannelType;

  @ApiProperty({ example: 'อีเมล Support', maxLength: 255 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title!: string;

  @ApiProperty({
    description: 'อีเมล เบอร์โทร หรือ URL ตาม type',
    maxLength: 500,
  })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  value!: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @ApiPropertyOptional({
    example: 'จ.–ศ. 08:30–16:30 น.',
    description: 'เวลาทำการหรือระยะเวลาตอบกลับ',
    maxLength: 255,
  })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  availability?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(9999)
  sort_order?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  is_published?: boolean;
}

export class UpdateSupportChannelDto extends PartialType(
  CreateSupportChannelDto,
) {}

export class SupportChannelQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ['all', 'published', 'hidden'] })
  @IsOptional()
  @IsIn(['all', 'published', 'hidden'])
  visibility?: 'all' | 'published' | 'hidden';
}
