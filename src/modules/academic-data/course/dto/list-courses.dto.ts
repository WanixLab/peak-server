import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../../common/dto/pagination.dto';

export class ListCoursesDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'กรองเฉพาะรายวิชาของภาควิชานี้',
  })
  @IsOptional()
  @IsUUID()
  department_id?: string;
}
