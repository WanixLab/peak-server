import { ApiProperty } from '@nestjs/swagger';
import {
  IsEmail,
  IsNotEmpty,
  IsString,
  IsUUID,
  MinLength,
} from 'class-validator';

export class RegisterDto {
  @ApiProperty({ example: 'developer.user' })
  @IsString()
  @IsNotEmpty()
  username!: string;

  @ApiProperty({ example: 'developer@example.com' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'Developer User' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ example: 'P@ssw0rd!', minLength: 8 })
  @IsString()
  @MinLength(8)
  password!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  status_id!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  user_type_id!: string;
}
