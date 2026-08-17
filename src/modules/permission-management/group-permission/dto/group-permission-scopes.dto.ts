import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsUUID, ValidateNested } from 'class-validator';

// 1 ขอบเขตข้อมูล = คณะ + ภาควิชา 1 คู่ (ภาควิชาต้องสังกัดคณะที่ระบุจริง)
export class GroupPermissionScopeItemDto {
  @ApiProperty({ format: 'uuid', description: 'faculty id (faculties.id)' })
  @IsUUID()
  faculty_id!: string;

  @ApiProperty({
    format: 'uuid',
    description: 'department id (departments.id)',
  })
  @IsUUID()
  department_id!: string;
}

/**
 * รายการขอบเขตข้อมูล — ใช้ทั้ง 2 endpoint:
 *  - POST .../scopes → เพิ่มขอบเขตเข้ากลุ่ม (append เฉพาะคู่ที่ยังไม่มี)
 *  - PUT  .../scopes → sync (ส่งมาเท่าไหร่ = ขอบเขตในกลุ่มเท่านั้น, ที่ไม่ส่ง = เอาออก)
 */
export class GroupPermissionScopesDto {
  @ApiProperty({ type: GroupPermissionScopeItemDto, isArray: true })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => GroupPermissionScopeItemDto)
  scopes!: GroupPermissionScopeItemDto[];
}
