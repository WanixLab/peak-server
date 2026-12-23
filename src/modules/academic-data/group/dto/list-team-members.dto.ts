import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../../common/dto/pagination.dto';

/** รายชื่อสมาชิกทีมทีละหน้า — ใช้ร่วมกันทุกหน้าที่แสดงสมาชิกของกลุ่ม */
export class ListTeamMembersDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    description: 'กรองตามรหัสบทบาทในกลุ่ม (user_types.code)',
    example: 'LEADER',
  })
  @IsOptional()
  @IsString()
  role?: string;
}

export class ListGroupTeamMembersDto extends ListTeamMembersDto {
  @ApiProperty({
    format: 'uuid',
    description: 'รายวิชาที่ต้องการดูสมาชิกของกลุ่มนี้ (จำเป็น)',
  })
  @IsUUID()
  course_id!: string;
}
