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
 * สร้างงานประเมินรอบถัดไปของชุด (round_no = รอบล่าสุด + 1)
 * ผู้ประเมิน ผู้ถูกประเมิน การแบ่งหัวข้อ และการตั้งค่าอื่น ๆ คัดลอกจากรอบล่าสุด
 * ส่วนแบบฟอร์ม/เกณฑ์ของรอบนี้ต้องระบุเอง (สร้างจาก template และเผยแพร่ไว้ก่อน)
 */
export class CreateNextRoundDto {
  @ApiProperty({ maxLength: 500, example: 'ประเมินทีม วงรอบ 2' })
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
    description: 'form_versions.id ที่เผยแพร่แล้วของรอบนี้',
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
    description: 'น้ำหนักของรอบนี้ (ไม่ระบุ = ใช้ค่าของรอบก่อน)',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  weight?: number;
}
