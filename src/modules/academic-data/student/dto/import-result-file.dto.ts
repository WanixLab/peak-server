import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { STUDENT_IMPORT_MAX_ROWS } from './import-students.dto';

/** 1 แถวในไฟล์ผลการนำเข้า — หน้าบ้านส่งผลจาก POST /students/import กลับมาให้จัดรูปแบบ */
export class ImportResultFileRowDto {
  @ApiProperty({ example: 6, description: 'เลขแถวในไฟล์ที่นำเข้า' })
  @IsInt()
  @Min(1)
  row_number!: number;

  @ApiProperty({ example: '69000011' })
  @IsString()
  @MaxLength(100)
  student_code!: string;

  @ApiProperty({ example: 'ธนภัทร วัฒนากุล' })
  @IsString()
  @MaxLength(500)
  name!: string;

  @ApiPropertyOptional({ example: '69000011' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  username?: string;

  @ApiPropertyOptional({ example: '69000011@go.buu.ac.th' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  email?: string;

  @ApiPropertyOptional({
    example: 'NS301 · ทีม A (หัวหน้ากลุ่ม) · นักพัฒนา Backend',
    description: 'ทีมที่เข้า (ข้อความพร้อมแสดง) — หลายทีมขึ้นบรรทัดใหม่',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  teams?: string;

  @ApiPropertyOptional({ description: 'รหัสผ่านชั่วคราว (เฉพาะแถวที่สำเร็จ)' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  temporary_password?: string;

  @ApiProperty({ enum: ['created', 'invalid', 'failed'] })
  @IsIn(['created', 'invalid', 'failed'])
  status!: 'created' | 'invalid' | 'failed';

  @ApiPropertyOptional({
    description: 'ข้อผิดพลาด/หมายเหตุ (ข้อความพร้อมแสดง)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  detail?: string;
}

export class ImportResultFileDto {
  @ApiProperty({ type: [ImportResultFileRowDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(STUDENT_IMPORT_MAX_ROWS)
  @ValidateNested({ each: true })
  @Type(() => ImportResultFileRowDto)
  rows!: ImportResultFileRowDto[];
}
