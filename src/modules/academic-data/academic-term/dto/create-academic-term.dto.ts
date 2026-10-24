import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { SemesterInputDto } from './semester-input.dto';

export class CreateAcademicTermDto {
  @ApiProperty({ example: 2569, description: 'ปีการศึกษา (พ.ศ.)' })
  @Type(() => Number)
  @IsInt()
  @Min(2400)
  @Max(2800)
  year!: number;

  @ApiPropertyOptional({
    type: SemesterInputDto,
    isArray: true,
    description:
      'ภาคเรียนของปีนี้ (optional) — insert พร้อมกับปีการศึกษาในทรานแซกชันเดียว',
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SemesterInputDto)
  semesters?: SemesterInputDto[];

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}
