import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import { GroupPermissionMenuItemDto } from './group-permission-menus.dto';
import { GroupPermissionScopeItemDto } from './group-permission-scopes.dto';

export class CreateGroupPermissionDto {
  @ApiProperty({ example: 'ผู้ดูแลระบบ' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({ example: 'เข้าถึงได้ทุกเมนู' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({
    example: 'DRAFT',
    description: 'สถานะของกลุ่ม (statuses.code)',
  })
  @IsString()
  @IsNotEmpty()
  status_code!: string;

  @ApiPropertyOptional({
    default: false,
    description:
      'กลุ่มระบบ — ตั้งได้เฉพาะ SYSTEM_MANAGER (แก้ได้เฉพาะ SYSTEM_MANAGER, ลบไม่ได้)',
  })
  @IsOptional()
  @IsBoolean()
  is_system?: boolean;

  @ApiPropertyOptional({
    default: false,
    description: 'เห็นข้อมูลทุกภาควิชา — ตั้งได้เฉพาะ SYSTEM_MANAGER',
  })
  @IsOptional()
  @IsBoolean()
  is_full_access?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;

  @ApiPropertyOptional({
    type: GroupPermissionMenuItemDto,
    isArray: true,
    description:
      'เมนู+สิทธิ์เริ่มต้นของกลุ่ม (optional) — insert พร้อมกับกลุ่มในทรานแซกชันเดียว',
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => GroupPermissionMenuItemDto)
  menus?: GroupPermissionMenuItemDto[];

  @ApiPropertyOptional({
    type: String,
    isArray: true,
    format: 'uuid',
    description:
      'user id เริ่มต้นของกลุ่ม (optional) — insert พร้อมกับกลุ่มในทรานแซกชันเดียว',
  })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID('all', { each: true })
  user_ids?: string[];

  @ApiPropertyOptional({
    type: GroupPermissionScopeItemDto,
    isArray: true,
    description:
      'ขอบเขตข้อมูลเริ่มต้นของกลุ่ม (optional) — insert พร้อมกับกลุ่มในทรานแซกชันเดียว',
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => GroupPermissionScopeItemDto)
  scopes?: GroupPermissionScopeItemDto[];
}
