import { ApiProperty } from '@nestjs/swagger';
import { ArrayUnique, IsArray, IsUUID } from 'class-validator';

/**
 * รายชื่อ user id — ใช้ทั้ง 2 endpoint:
 *  - POST .../users → เพิ่มคนเข้ากลุ่ม (append เฉพาะที่ยังไม่อยู่)
 *  - PUT  .../users → sync (ส่งมาเท่าไหร่ = คนในกลุ่มเท่านั้น, ที่ไม่ส่ง = เอาออก)
 */
export class GroupPermissionUsersDto {
  @ApiProperty({
    type: String,
    isArray: true,
    format: 'uuid',
    example: [
      '11111111-1111-1111-1111-111111111111',
      '22222222-2222-2222-2222-222222222222',
    ],
    description: 'array ของ user id',
  })
  @IsArray()
  @ArrayUnique()
  @IsUUID('all', { each: true })
  user_ids!: string[];
}
