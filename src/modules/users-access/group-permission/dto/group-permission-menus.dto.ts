import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayUnique, IsArray, IsUUID, ValidateNested } from 'class-validator';

// 1 เมนูที่ให้สิทธิ์ = เมนู 1 ตัว + ชุด action ที่ทำได้บนเมนูนั้น
export class GroupPermissionMenuItemDto {
  @ApiProperty({ format: 'uuid', description: 'menu id (menus.id)' })
  @IsUUID()
  menu_id!: string;

  @ApiProperty({
    type: String,
    isArray: true,
    format: 'uuid',
    description:
      'array ของ menu action id (menu_actions.id) ที่ให้สิทธิ์บนเมนูนี้',
  })
  @IsArray()
  @ArrayUnique()
  @IsUUID('all', { each: true })
  menu_action_ids!: string[];
}

/**
 * รายการเมนู+สิทธิ์ — ใช้ทั้ง 2 endpoint:
 *  - POST .../menus → เพิ่มเมนูเข้ากลุ่ม (append เฉพาะคู่ที่ยังไม่มี)
 *  - PUT  .../menus → sync (ส่งมาเท่าไหร่ = สิทธิ์ในกลุ่มเท่านั้น, ที่ไม่ส่ง = เอาออก)
 */
export class GroupPermissionMenusDto {
  @ApiProperty({ type: GroupPermissionMenuItemDto, isArray: true })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => GroupPermissionMenuItemDto)
  menus!: GroupPermissionMenuItemDto[];
}
