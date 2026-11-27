import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  Matches,
  Max,
  Min,
} from 'class-validator';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

// ตัวอย่างสมาชิกของหลายกลุ่มในคำขอเดียว — ระบุเป็นคู่ "groupId:courseId" คั่นด้วย ,
export class MemberPreviewsQueryDto {
  @ApiProperty({
    type: String,
    description: 'คู่ groupId:courseId คั่นด้วย , (สูงสุด 50 คู่)',
    example: 'uuid-group:uuid-course',
  })
  @Transform(({ value }: { value: unknown }) =>
    (Array.isArray(value)
      ? value.join(',')
      : typeof value === 'string'
        ? value
        : ''
    )
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  )
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @Matches(new RegExp(`^${UUID}:${UUID}$`), { each: true })
  pairs!: string[];

  @ApiPropertyOptional({ default: 6, minimum: 1, maximum: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  limit: number = 6;
}
