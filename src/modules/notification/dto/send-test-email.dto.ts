import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, Matches } from 'class-validator';

export class SendTestEmailDto {
  @ApiProperty({ description: 'อีเมลผู้รับ', example: 'someone@example.com' })
  @IsEmail()
  to: string;

  @ApiPropertyOptional({
    description:
      'ชื่อ template (ไม่ใส่ = ส่งทุกแบบ) ดูรายชื่อที่ GET /notifications/test-email/templates',
    example: 'password-reset',
  })
  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9-]+$/)
  template?: string;
}
