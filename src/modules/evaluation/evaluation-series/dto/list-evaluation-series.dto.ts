import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../../common/dto/pagination.dto';

export class ListEvaluationSeriesDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'กรองตามรายวิชา' })
  @IsOptional()
  @IsUUID()
  course_id?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'กรองตามภาคการศึกษา' })
  @IsOptional()
  @IsUUID()
  semester_id?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'เฉพาะชุดนี้ (ลิงก์มาจากงานประเมินของชุด)',
  })
  @IsOptional()
  @IsUUID()
  series_id?: string;
}
