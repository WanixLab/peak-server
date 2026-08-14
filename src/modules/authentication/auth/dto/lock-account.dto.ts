import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsISO8601, IsOptional, Min } from 'class-validator';

/**
 * ระบุเวลาล็อกได้ 2 แบบ (เลือกอย่างใดอย่างหนึ่ง):
 * - until: ล็อกจนถึงเวลานี้ (ISO 8601)
 * - minutes: ล็อกเป็นจำนวนนาทีนับจากตอนนี้
 * ถ้าไม่ส่งอะไรมา → ใช้ค่า default จาก config (AUTH_LOCKOUT_DURATION_SEC)
 */
export class LockAccountDto {
  @ApiPropertyOptional({
    description: 'ล็อกจนถึงเวลานี้ (ISO 8601)',
    example: '2026-07-12T14:00:00.000Z',
  })
  @IsOptional()
  @IsISO8601()
  until?: string;

  @ApiPropertyOptional({
    description: 'หรือระบุจำนวนนาทีที่จะล็อก',
    example: 30,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  minutes?: number;
}
