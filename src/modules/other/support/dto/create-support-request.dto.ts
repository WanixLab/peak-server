import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export const SUPPORT_ISSUE_TYPES = [
  'LOGIN_FAILED',
  'ACCOUNT_LOCKED',
  'NO_PERMISSION',
  'FORGOT_USERNAME',
  'OTHER',
] as const;
export type SupportIssueType = (typeof SUPPORT_ISSUE_TYPES)[number];

const Trim = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );

export class CreateSupportRequestDto {
  @ApiProperty({ enum: SUPPORT_ISSUE_TYPES })
  @IsIn(SUPPORT_ISSUE_TYPES)
  issue_type!: SupportIssueType;

  @ApiProperty({ example: 'สมชาย ใจดี', maxLength: 255 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name!: string;

  @ApiProperty({ example: 'name@example.com', maxLength: 255 })
  @Trim()
  @IsEmail()
  @MaxLength(255)
  email!: string;

  @ApiPropertyOptional({ maxLength: 255 })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  username?: string;

  @ApiProperty({ maxLength: 5000 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  details!: string;
}
