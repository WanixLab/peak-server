import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID } from 'class-validator';
import { COURSE_ASSESSMENT_TYPES } from './create-course.dto';
import { PaginationQueryDto } from '../../../../common/dto/pagination.dto';

export class ListCoursesDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'กรองเฉพาะรายวิชาของภาควิชานี้',
  })
  @IsOptional()
  @IsUUID()
  department_id?: string;

  @ApiPropertyOptional({ description: 'statuses.code เช่น ACTIVE, DRAFT' })
  @IsOptional()
  @IsString()
  status_code?: string;

  @ApiPropertyOptional({ enum: COURSE_ASSESSMENT_TYPES })
  @IsOptional()
  @IsIn(COURSE_ASSESSMENT_TYPES)
  assessment_type?: string;
}
