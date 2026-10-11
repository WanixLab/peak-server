import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MinLength,
} from 'class-validator';

export class CreateUserDto {
  @ApiProperty({ example: 'developer.user' })
  @IsString()
  @IsNotEmpty()
  username!: string;

  @ApiProperty({ example: 'Developer User' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ example: 'developer@example.com' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'P@ssw0rd!', minLength: 8 })
  @IsString()
  @MinLength(8)
  password!: string;

  @ApiProperty({ example: 'ACTIVE' })
  @IsString()
  @IsNotEmpty()
  status_code!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  user_type_id!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  profile_url?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  must_change_password?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}
