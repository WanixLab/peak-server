import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const APPLICATION_LOG_LEVELS = ['ERROR', 'WARN', 'INFO'] as const;
export type ApplicationLogLevel = (typeof APPLICATION_LOG_LEVELS)[number];

export const REQUEST_LOG_RESULTS = [
  'SUCCESS',
  'CLIENT_ERROR',
  'SERVER_ERROR',
] as const;
export type RequestLogResult = (typeof REQUEST_LOG_RESULTS)[number];

const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;

/** รายการเรียงใหม่สุดก่อนเสมอ — ไม่ส่ง from = ตั้งแต่ต้นวันนี้ */
class ListSystemLogsDto {
  @ApiPropertyOptional({ default: 0, minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  page: number = 0;

  @ApiPropertyOptional({ default: 25, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  page_size: number = 25;

  @ApiPropertyOptional({ description: 'ค้นหาในข้อความและรหัส request' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  keyword?: string;

  @ApiPropertyOptional({ description: 'ตั้งแต่เวลา (ISO 8601)' })
  @IsOptional()
  @IsISO8601()
  from?: string;

  @ApiPropertyOptional({ description: 'ถึงเวลา (ISO 8601)' })
  @IsOptional()
  @IsISO8601()
  to?: string;
}

export class ListApplicationLogsDto extends ListSystemLogsDto {
  @ApiPropertyOptional({ enum: APPLICATION_LOG_LEVELS })
  @IsOptional()
  @IsIn(APPLICATION_LOG_LEVELS)
  level?: ApplicationLogLevel;
}

export class ListRequestLogsDto extends ListSystemLogsDto {
  @ApiPropertyOptional({ enum: REQUEST_LOG_RESULTS })
  @IsOptional()
  @IsIn(REQUEST_LOG_RESULTS)
  result?: RequestLogResult;

  @ApiPropertyOptional({ enum: HTTP_METHODS })
  @IsOptional()
  @IsIn(HTTP_METHODS)
  method?: string;
}
