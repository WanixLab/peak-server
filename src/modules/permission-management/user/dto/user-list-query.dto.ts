import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../../common/dto/pagination.dto';

/** query ของ GET /user — pagination + filter ประเภท/สถานะ (`keyword` ค้น name/email/username) */
export class UserListQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'กรองตามประเภทผู้ใช้งาน',
  })
  @IsOptional()
  @IsUUID()
  user_type_id?: string;

  @ApiPropertyOptional({
    description:
      'กรองตาม status code — `SUSPENDED` = บัญชีที่ถูกล็อกอยู่ (locked_until > ตอนนี้)',
  })
  @IsOptional()
  @IsString()
  status_code?: string;

  @ApiPropertyOptional({
    type: String,
    description:
      'id ผู้ใช้ที่ให้ขึ้นก่อน (คั่นด้วย comma) — เช่นสมาชิกที่ติ๊กไว้ในตัวเลือกสมาชิก',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string'
      ? value.split(',').filter(Boolean)
      : Array.isArray(value)
        ? (value as string[])
        : undefined,
  )
  @IsUUID('all', { each: true })
  pinned_ids?: string[];
}
