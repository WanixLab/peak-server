import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional } from 'class-validator';
import {
  EXPORT_FORMATS,
  EXPORT_ORIENTATIONS,
  type ExportFormat,
  type ExportOrientation,
} from '../export/export-document';

/** ตัวเลือกไฟล์ที่ใช้ร่วมกันของการส่งออกทุกแบบ */
export interface ExportFileOptions {
  format?: ExportFormat;
  orientation?: ExportOrientation;
  signatures?: boolean;
}

type Constructor<T = object> = new (...args: any[]) => T;

/** เติม format / orientation / signatures ให้ DTO ของการส่งออก */
export function WithExportFileOptions<T extends Constructor>(Base: T) {
  class ExportFileOptionsDto extends Base implements ExportFileOptions {
    @ApiPropertyOptional({ enum: EXPORT_FORMATS, default: 'xlsx' })
    @IsOptional()
    @IsIn(EXPORT_FORMATS)
    format?: ExportFormat;

    @ApiPropertyOptional({
      enum: EXPORT_ORIENTATIONS,
      default: 'landscape',
      description: 'แนวกระดาษ (เฉพาะ PDF)',
    })
    @IsOptional()
    @IsIn(EXPORT_ORIENTATIONS)
    orientation?: ExportOrientation;

    @ApiPropertyOptional({
      default: false,
      description: 'ใส่ช่องลงนามท้ายเอกสาร (เฉพาะ PDF)',
    })
    @IsOptional()
    @IsBoolean()
    signatures?: boolean;
  }
  return ExportFileOptionsDto;
}
