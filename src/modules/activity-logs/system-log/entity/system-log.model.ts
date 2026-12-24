import { ApiProperty } from '@nestjs/swagger';
import { PagedResult } from '../../../../common/dto/pagination.dto';
import {
  APPLICATION_LOG_LEVELS,
  REQUEST_LOG_RESULTS,
} from '../dto/list-system-logs.dto';
import type {
  ApplicationLogLevel,
  RequestLogResult,
} from '../dto/list-system-logs.dto';

export class ApplicationLogModel {
  @ApiProperty({ description: 'ชื่อไฟล์:เลขบรรทัด' })
  id!: string;

  @ApiProperty({ example: '2026-12-24T10:15:30.123+07:00' })
  time!: string;

  @ApiProperty({ enum: APPLICATION_LOG_LEVELS })
  level!: ApplicationLogLevel;

  @ApiProperty({ type: String, nullable: true, description: 'ส่วนของระบบ' })
  context!: string | null;

  @ApiProperty()
  message!: string;

  @ApiProperty({ type: String, nullable: true })
  stack!: string | null;

  @ApiProperty({ type: String, nullable: true })
  request_id!: string | null;
}

export class RequestLogModel {
  @ApiProperty({ description: 'ชื่อไฟล์:เลขบรรทัด' })
  id!: string;

  @ApiProperty({ example: '2026-12-24T10:15:30.123+07:00' })
  time!: string;

  @ApiProperty({ enum: REQUEST_LOG_RESULTS })
  result!: RequestLogResult;

  @ApiProperty()
  method!: string;

  @ApiProperty()
  url!: string;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'null = ผู้เรียกยกเลิกก่อนได้คำตอบ',
  })
  status_code!: number | null;

  @ApiProperty()
  duration_ms!: number;

  @ApiProperty({ type: String, nullable: true })
  ip!: string | null;

  @ApiProperty({ type: String, nullable: true })
  username!: string | null;

  @ApiProperty({ type: String, nullable: true })
  user_agent!: string | null;

  @ApiProperty({ type: String, nullable: true })
  error!: string | null;

  @ApiProperty()
  request_id!: string;
}

export class PagedApplicationLogModel extends PagedResult(ApplicationLogModel) {
  @ApiProperty({
    description: 'จำนวนแยกตามระดับ (ไม่นับตัวกรอง level)',
    example: { ERROR: 1, WARN: 2, INFO: 30 },
  })
  counts!: Record<ApplicationLogLevel, number>;
}

export class PagedRequestLogModel extends PagedResult(RequestLogModel) {
  @ApiProperty({
    description: 'จำนวนแยกตามผลลัพธ์ (ไม่นับตัวกรอง result)',
    example: { SUCCESS: 30, CLIENT_ERROR: 2, SERVER_ERROR: 1 },
  })
  counts!: Record<RequestLogResult, number>;
}
