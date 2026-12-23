import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';

/**
 * สร้างงานประเมินครั้งถัดไปของชุด (round_no = ครั้งล่าสุด + 1)
 * ผู้ประเมิน ผู้ถูกประเมิน การแบ่งหัวข้อ และการตั้งค่าอื่น ๆ คัดลอกจากครั้งล่าสุด
 * ส่วนแบบฟอร์ม/เกณฑ์ของครั้งนี้ต้องระบุเอง (สร้างจาก template และเผยแพร่ไว้ก่อน)
 */
export class CreateNextRoundDto {
  @ApiProperty({ maxLength: 500, example: 'ประเมินทีม ครั้งที่ 2' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  title!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({
    format: 'uuid',
    description: 'form_versions.id ที่เผยแพร่แล้วของครั้งนี้',
  })
  @IsUUID()
  form_version_id!: string;

  @ApiProperty({
    format: 'uuid',
    description: 'rubrics.id ของ form version นี้',
  })
  @IsUUID()
  rubric_id!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  @IsDateString()
  start_at!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  @IsDateString()
  due_at!: string;

  @ApiPropertyOptional({
    minimum: 0,
    description: 'น้ำหนักของครั้งนี้ (ไม่ระบุ = ใช้ค่าของครั้งก่อน)',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  weight?: number;
}
