import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
} from 'class-validator';
import { PaginationQueryDto } from '../../../../common/dto/pagination.dto';

// query params สำหรับดึงรายการ audit log (ใช้ร่วมกันหลาย endpoint)
export class ListAuditLogsDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'กรองตามรหัส module เช่น USER' })
  @IsOptional()
  @IsString()
  module_code?: string;

  @ApiPropertyOptional({ description: 'กรองตามรหัสเหตุการณ์' })
  @IsOptional()
  @IsString()
  event_code?: string;

  @ApiPropertyOptional({ description: 'กรองตามประเภทการกระทำ เช่น UPDATE' })
  @IsOptional()
  @IsString()
  action_type?: string;

  @ApiPropertyOptional({ description: 'กรองตามชนิด entity เช่น user' })
  @IsOptional()
  @IsString()
  entity_type?: string;

  @ApiPropertyOptional({ description: 'กรองตาม id ของผู้กระทำ' })
  @IsOptional()
  @IsString()
  actor_id?: string;

  @ApiPropertyOptional({ description: 'กรองตามสถานะ (สำเร็จ/ไม่สำเร็จ)' })
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  status?: boolean;

  @ApiPropertyOptional({
    description: 'กรองตามผลลัพธ์',
    enum: ['SUCCESS', 'WARNING', 'FAILED'],
  })
  @IsOptional()
  @IsIn(['SUCCESS', 'WARNING', 'FAILED'])
  result?: string;

  @ApiPropertyOptional({ description: 'ตั้งแต่วันที่ (ISO 8601)' })
  @IsOptional()
  @IsISO8601()
  from?: string;

  @ApiPropertyOptional({ description: 'ถึงวันที่ (ISO 8601)' })
  @IsOptional()
  @IsISO8601()
  to?: string;

  @ApiPropertyOptional({
    description: 'ค้นหาใน event_name / description / actor_name',
  })
  @IsOptional()
  @IsString()
  search?: string;
}
