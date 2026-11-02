import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import {
  SERIES_EXPORT_COLUMNS,
  type SeriesExportColumn,
} from '../series-export-file';

/** ตัวเลือกไฟล์คะแนนรายวงรอบ — ไม่ส่ง = ทุกคน / ทุกกลุ่มคอลัมน์ */
export class ExportSeriesDto {
  @ApiPropertyOptional({
    type: [String],
    description: 'students.id / groups.id ที่จะส่งออก (ไม่ส่ง = ทุกคนในชุด)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10000)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  target_ids?: string[];

  @ApiPropertyOptional({ enum: SERIES_EXPORT_COLUMNS, isArray: true })
  @IsOptional()
  @IsArray()
  @IsIn(SERIES_EXPORT_COLUMNS, { each: true })
  columns?: SeriesExportColumn[];
}
