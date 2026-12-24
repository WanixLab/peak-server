import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../../common/dto/pagination.dto';

/** ผู้ประเมินของผู้ถูกประเมินหนึ่งราย ทีละหน้า */
export class ListTargetEvaluatorsDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'assignment_matches.id' })
  @IsOptional()
  @IsUUID()
  match_id?: string;

  @ApiPropertyOptional({ enum: ['submitted', 'pending'] })
  @IsOptional()
  @IsIn(['submitted', 'pending'])
  status?: 'submitted' | 'pending';
}
