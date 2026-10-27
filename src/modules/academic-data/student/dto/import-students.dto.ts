import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

/** จำนวนแถวสูงสุดต่อการนำเข้า 1 ครั้ง — ตรงกับที่เขียนไว้ในเทมเพลต */
export const STUDENT_IMPORT_MAX_ROWS = 500;

/**
 * 1 แถวจาก sheet “กรอกข้อมูล” — ทุกช่องเป็นข้อความดิบตามที่อ่านจากไฟล์
 * ค่าว่าง/ผิดรูปแบบไม่ทำให้ทั้งคำขอล้ม แต่จะถูกรายงานเป็น error รายแถว
 */
export class ImportStudentRowDto {
  @ApiProperty({
    example: 6,
    description: 'เลขแถวในไฟล์ — ใช้อ้างอิงตอนแสดงผล',
  })
  @IsInt()
  @Min(1)
  row_number!: number;

  @ApiPropertyOptional({ example: '69000011' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  student_code?: string;

  @ApiPropertyOptional({ example: 'ธนภัทร วัฒนากุล' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  name?: string;

  @ApiPropertyOptional({ example: '69000011@go.buu.ac.th' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  email?: string;

  @ApiPropertyOptional({ example: '69000011' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  username?: string;

  @ApiPropertyOptional({
    example: 'CMD',
    description: 'departments.code ของสาขา',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  department_code?: string;

  @ApiPropertyOptional({
    example: '2026',
    description: 'ปีที่เข้าศึกษา (ค.ศ.)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  admission_year?: string;

  // ---- ทีม (ไม่บังคับ) — หลายทีมคั่นด้วย | โดยรหัสวิชาเรียงคู่กับชื่อทีม ----

  @ApiPropertyOptional({
    example: 'NS301',
    description:
      'courses.course_code ของทีม — หลายทีมคั่นด้วย | ตามลำดับเดียวกับชื่อทีม (ใส่วิชาเดียว = ใช้กับทุกทีม)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  course_code?: string;

  @ApiPropertyOptional({
    example: 'ทีม A',
    description:
      'ชื่อทีม — ตรงกับทีมเดิมในวิชานั้นจะเข้าทีมเดิม ไม่ตรงจะสร้างทีมใหม่ หลายทีมคั่นด้วย |',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  team_name?: string;

  @ApiPropertyOptional({
    example: 'สมาชิก',
    description:
      'สมาชิก | หัวหน้ากลุ่ม (หรือ MEMBER/LEADER) — จำเป็นเมื่อใส่ทีม ใช้กับทุกทีมในแถว (นักศึกษาเป็นที่ปรึกษากลุ่มไม่ได้)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  team_role?: string;

  @ApiPropertyOptional({ example: 'นักพัฒนา Backend' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  team_position?: string;
}

export class ImportStudentsDto {
  @ApiProperty({
    type: [ImportStudentRowDto],
    maxItems: STUDENT_IMPORT_MAX_ROWS,
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(STUDENT_IMPORT_MAX_ROWS)
  @ValidateNested({ each: true })
  @Type(() => ImportStudentRowDto)
  rows!: ImportStudentRowDto[];
}
