import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../../common/dto/pagination.dto';

export class ListMenusDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'กรองเฉพาะเมนูลูกของเมนูนี้',
  })
  @IsOptional()
  @IsUUID()
  parent_id?: string;

  @ApiPropertyOptional({
    default: false,
    description: 'true = เอาเฉพาะเมนูระดับบนสุด (parent_id เป็น null)',
  })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  root_only?: boolean;
}
