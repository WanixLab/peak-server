import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { EVALUATION_TYPES } from '../../../evaluation/evaluator-assignment/dto/create-evaluator-assignment.dto';

export const DASHBOARD_ASSIGNMENT_STATUSES = [
  'SCHEDULED',
  'ACTIVE',
  'CLOSED',
] as const;

/** ตัวกรองบนแถบตัวกรองของแดชบอร์ด ใช้ร่วมกันทุก widget */
export class DashboardFilterQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  faculty_id?: string;

  @ApiPropertyOptional({ enum: DASHBOARD_ASSIGNMENT_STATUSES })
  @IsOptional()
  @IsIn(DASHBOARD_ASSIGNMENT_STATUSES)
  status?: string;

  @ApiPropertyOptional({ enum: EVALUATION_TYPES })
  @IsOptional()
  @IsIn(EVALUATION_TYPES)
  evaluation_type?: string;
}

/** widget ที่แบ่งหน้า: ส่งกลับเฉพาะหน้าที่ขอ */
export class DashboardPageQueryDto extends DashboardFilterQueryDto {
  @ApiPropertyOptional({ default: 1, description: 'หน้า (เริ่มที่ 1)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({ default: 5, enum: [5, 10] })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  size: number = 5;
}
