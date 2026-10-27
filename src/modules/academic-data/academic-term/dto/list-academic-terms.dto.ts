import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../../../common/dto/pagination.dto';

export class ListAcademicTermsDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'กรองเฉพาะปีการศึกษานี้ (ค.ศ.)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  year?: number;
}
