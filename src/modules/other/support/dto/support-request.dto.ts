import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../../../common/dto/pagination.dto';
import { SUPPORT_ISSUE_TYPES } from './create-support-request.dto';
import type { SupportIssueType } from './create-support-request.dto';

export const SUPPORT_REQUEST_STATUSES = [
  'NEW',
  'IN_PROGRESS',
  'RESOLVED',
  'CLOSED',
] as const;
export type SupportRequestStatus = (typeof SUPPORT_REQUEST_STATUSES)[number];

export class SupportRequestQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: SUPPORT_REQUEST_STATUSES })
  @IsOptional()
  @IsIn(SUPPORT_REQUEST_STATUSES)
  status?: SupportRequestStatus;

  @ApiPropertyOptional({ enum: SUPPORT_ISSUE_TYPES })
  @IsOptional()
  @IsIn(SUPPORT_ISSUE_TYPES)
  issue_type?: SupportIssueType;
}

export class UpdateSupportRequestDto {
  @ApiPropertyOptional({ enum: SUPPORT_REQUEST_STATUSES })
  @IsOptional()
  @IsIn(SUPPORT_REQUEST_STATUSES)
  status?: SupportRequestStatus;

  @ApiPropertyOptional({
    maxLength: 5000,
    description: 'บันทึกภายในของทีม Support (ผู้ส่งคำขอไม่เห็น)',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  resolution_note?: string;
}
