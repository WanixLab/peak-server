import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MinLength } from 'class-validator';

export class ChangePasswordDto {
  @ApiProperty({ description: 'รหัสผ่านปัจจุบัน (ใช้ยืนยันตัวตน)' })
  @IsString()
  @IsNotEmpty()
  currentPassword!: string;

  @ApiProperty({ description: 'รหัสผ่านใหม่', minLength: 8 })
  @IsString()
  @MinLength(8)
  newPassword!: string;
}
