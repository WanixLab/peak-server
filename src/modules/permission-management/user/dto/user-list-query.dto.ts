import { ApiPropertyOptional } from '@nestjs/swagger';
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
}
