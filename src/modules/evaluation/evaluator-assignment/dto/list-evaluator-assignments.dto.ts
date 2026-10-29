import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../../common/dto/pagination.dto';

export class ListEvaluatorAssignmentsDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'กรองเฉพาะการมอบหมายของรายวิชานี้',
  })
  @IsOptional()
  @IsUUID()
  course_id?: string;
}
