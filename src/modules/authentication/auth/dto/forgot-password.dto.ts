import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class ForgotPasswordDto {
  @ApiProperty({ description: 'อีเมลหรือชื่อผู้ใช้' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  identifier!: string;
}
