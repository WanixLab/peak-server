import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class LoginDto {
  @ApiProperty({
    example: 'developer.user',
    description: 'Username หรือ email ก็ได้',
  })
  @IsString()
  @IsNotEmpty()
  identifier!: string;

  @ApiProperty({ example: 'P@ssw0rd!' })
  @IsString()
  @IsNotEmpty()
  password!: string;

  @ApiPropertyOptional({
    example: false,
    default: false,
    description: 'จำการเข้าสู่ระบบไว้นานขึ้น (remember me)',
  })
  @IsOptional()
  @IsBoolean()
  rememberMe?: boolean;
}
