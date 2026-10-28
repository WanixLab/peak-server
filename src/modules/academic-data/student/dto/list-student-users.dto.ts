import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class ListStudentUsersDto {
  @ApiPropertyOptional({
    description: 'ค้นหาจากชื่อ / ชื่อผู้ใช้ / อีเมล',
    maxLength: 255,
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  keyword?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'นักศึกษาที่กำลังแก้ไข — รวมบัญชีที่ผูกกับนักศึกษาคนนี้อยู่ด้วย (ใช้ตอนแก้ไข)',
  })
  @IsOptional()
  @IsUUID()
  student_id?: string;
}
