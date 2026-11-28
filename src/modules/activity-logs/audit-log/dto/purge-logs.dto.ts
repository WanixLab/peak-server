import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsISO8601, IsOptional } from 'class-validator';

export const LOG_PURGE_TARGETS = ['audit', 'auth', 'all'] as const;
export type LogPurgeTarget = (typeof LOG_PURGE_TARGETS)[number];

/** ช่วงเวลาของ log ที่จะนับ/ลบ — ไม่ส่ง from = ตั้งแต่แรก, ไม่ส่ง to = ถึงปัจจุบัน */
export class PurgeLogsDto {
  @ApiPropertyOptional({ example: '2026-01-01T00:00:00.000Z' })
  @IsOptional()
  @IsISO8601()
  from?: string;

  @ApiPropertyOptional({ example: '2026-06-30T23:59:59.999Z' })
  @IsOptional()
  @IsISO8601()
  to?: string;

  @ApiPropertyOptional({ enum: LOG_PURGE_TARGETS, default: 'all' })
  @IsOptional()
  @IsIn(LOG_PURGE_TARGETS)
  target?: LogPurgeTarget;
}
