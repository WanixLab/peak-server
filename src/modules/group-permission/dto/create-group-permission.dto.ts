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
