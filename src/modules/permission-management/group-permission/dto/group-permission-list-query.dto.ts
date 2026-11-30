import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';
import { PaginationQueryDto } from '../../../../common/dto/pagination.dto';

/** query ของ GET /group-permission — pagination + filter สถานะ (`keyword` ค้นชื่อกลุ่ม) */
export class GroupPermissionListQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    description:
      'กรองตาม status code ของกลุ่ม เช่น `ACTIVE`, `DRAFT`, `INACTIVE`',
  })
  @IsOptional()
  @IsString()
  status_code?: string;
}
