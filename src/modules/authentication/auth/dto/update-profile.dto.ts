import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

/** Fields a signed-in user is allowed to change on their own account. */
export class UpdateProfileDto {
  @ApiPropertyOptional({ example: 'สมชาย ใจดี' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name?: string;

  @ApiPropertyOptional({ example: 'somchai@peak.ac.th' })
  @IsOptional()
  @IsEmail()
  @MaxLength(320)
  email?: string;

  @ApiPropertyOptional({
    description: 'URL รูปโปรไฟล์ ส่งค่าว่างเพื่อลบรูป',
    example: 'https://example.com/avatar.jpg',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  profile_url?: string;
}
