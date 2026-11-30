import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Min } from 'class-validator';

/** รายละเอียดประวัติ 1 รายการ — เลือกครั้งที่ส่งที่ต้องการดู */
export class EvaluationHistoryDetailDto {
  @ApiPropertyOptional({ description: 'ครั้งที่ส่ง (ไม่ส่ง = ครั้งล่าสุด)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  attempt?: number;
}
