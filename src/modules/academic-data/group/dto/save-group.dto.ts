import {
  ApiProperty,
  ApiPropertyOptional,
  OmitType,
  PartialType,
} from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';

/** บทบาทในกลุ่ม — user_types.code ที่ใช้เป็น group_members.role_id */
export const GROUP_MEMBER_ROLES = ['ADVISOR', 'LEADER', 'MEMBER'] as const;
export type GroupMemberRole = (typeof GROUP_MEMBER_ROLES)[number];

export class GroupMemberInputDto {
  @ApiProperty({ format: 'uuid', description: 'users.id ของสมาชิก' })
  @IsUUID()
  user_id!: string;

  @ApiProperty({ enum: GROUP_MEMBER_ROLES, example: 'MEMBER' })
  @IsIn(GROUP_MEMBER_ROLES)
  role_code!: GroupMemberRole;

  @ApiPropertyOptional({ example: 'Frontend', maxLength: 255 })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  position?: string;
}

export class CreateGroupDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'รายวิชาที่กลุ่มนี้ใช้ — สมาชิกทุกคนผูกกับวิชานี้ (courses.id)',
  })
  @IsUUID()
  course_id!: string;

  @ApiProperty({ example: 'ทีมพัฒนาเว็บแอปพลิเคชัน', maxLength: 500 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  // กลุ่มผูกกับรายวิชาผ่านสมาชิกเท่านั้น — กลุ่มที่ไม่มีสมาชิกจะไม่อยู่ในวิชาใดเลย
  @ApiProperty({ type: [GroupMemberInputDto], minItems: 1 })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => GroupMemberInputDto)
  members!: GroupMemberInputDto[];
}

/**
 * แก้ไขกลุ่มในบริบทของรายวิชาหนึ่ง — ต้องระบุ course_id เสมอ
 * ส่ง members มา = แทนที่สมาชิกทั้งหมดของกลุ่มในรายวิชานั้น
 */
export class UpdateGroupDto extends PartialType(
  OmitType(CreateGroupDto, ['course_id'] as const),
) {
  @ApiProperty({ format: 'uuid', description: 'รายวิชาที่กำลังแก้ไขกลุ่ม' })
  @IsUUID()
  course_id!: string;
}
