import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

// ใช้ยืนยันรหัสผ่านก่อนทำ action สำคัญ (เช่น ลบข้อมูล / เปลี่ยนสิทธิ์)
export class ConfirmPasswordDto {
  @ApiProperty({ description: 'รหัสผ่านของผู้ใช้ที่ล็อกอินอยู่' })
  @IsString()
  @IsNotEmpty()
  password!: string;
}
