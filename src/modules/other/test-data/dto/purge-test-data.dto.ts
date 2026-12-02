import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMinSize, IsArray, IsString } from 'class-validator';

export class PurgeTestDataDto {
  @ApiProperty({
    type: String,
    example: 'test.superadmin,test.instructor.main',
    description:
      'ชื่อผู้ใช้ของบัญชีทดสอบ (คั่นด้วย comma) — บัญชีที่บัญชีเหล่านี้สร้างนับเป็นบัญชีทดสอบด้วย',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string'
      ? value
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean)
      : value,
  )
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  usernames!: string[];
}
