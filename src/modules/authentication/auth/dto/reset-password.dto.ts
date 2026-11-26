import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Length, MinLength } from 'class-validator';

export class ResetPasswordDto {
  @ApiProperty({ description: 'token จากลิงก์ในอีเมล' })
  @IsString()
  @IsNotEmpty()
  @Length(64, 64)
  token!: string;

  @ApiProperty({ description: 'รหัสผ่านใหม่', minLength: 8 })
  @IsString()
  @MinLength(8)
  newPassword!: string;
}
