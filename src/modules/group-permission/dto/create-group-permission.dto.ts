import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';

export class CreateGroupPermissionDto {
  @ApiProperty({ example: 'ADMIN', description: 'รหัสกลุ่ม (ห้ามซ้ำ)' })
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiProperty({ example: 'ผู้ดูแลระบบ' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({ example: 'เข้าถึงได้ทุกเมนู' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ format: 'uuid', description: 'สถานะของกลุ่ม (statuses.id)' })
  @IsUUID()
  status_id!: string;

  @ApiPropertyOptional({
    default: false,
    description: 'กลุ่มระบบ (ตั้ง true แล้วจะแก้/ลบไม่ได้)',
  })
  @IsOptional()
  @IsBoolean()
  is_system?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}
