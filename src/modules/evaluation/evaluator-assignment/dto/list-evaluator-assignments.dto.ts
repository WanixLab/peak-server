import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../../common/dto/pagination.dto';

export class ListEvaluatorAssignmentsDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'กรองเฉพาะการมอบหมายของรายวิชานี้',
  })
  @IsOptional()
  @IsUUID()
  course_id?: string;

  @ApiPropertyOptional({ description: 'evaluation_type เช่น SELF, PEER' })
  @IsOptional()
  @IsString()
  evaluation_type?: string;

  @ApiPropertyOptional({ enum: ['scheduled', 'active', 'closed'] })
  @IsOptional()
  @IsIn(['scheduled', 'active', 'closed'])
  status?: 'scheduled' | 'active' | 'closed';
}
