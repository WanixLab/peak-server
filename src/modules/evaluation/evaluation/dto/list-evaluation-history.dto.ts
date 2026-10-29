import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsISO8601, IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../../../common/dto/pagination.dto';
import { EVALUATION_TYPES } from '../../evaluator-assignment/dto/create-evaluator-assignment.dto';

export class ListEvaluationHistoryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: EVALUATION_TYPES })
  @IsOptional()
  @IsIn(EVALUATION_TYPES)
  evaluation_type?: string;

  @ApiPropertyOptional({ description: 'ส่งตั้งแต่วันที่ (ISO 8601)' })
  @IsOptional()
  @IsISO8601()
  from?: string;

  @ApiPropertyOptional({ description: 'ส่งถึงวันที่ (ISO 8601)' })
  @IsOptional()
  @IsISO8601()
  to?: string;
}
