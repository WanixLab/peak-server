import { ApiProperty } from '@nestjs/swagger';
import { EXPORT_FORMATS, type ExportFormat } from '../export/export-document';

export class ExportPreviewColumnModel {
  @ApiProperty()
  header!: string;

  @ApiProperty({ description: 'ความกว้างคอลัมน์ในไฟล์ (หน่วยของ Excel)' })
  width!: number;

  @ApiProperty({ enum: ['left', 'center'], required: false })
  align?: 'left' | 'center';

  @ApiProperty({ required: false })
  wrap?: boolean;

  @ApiProperty({ required: false, description: 'แสดงทศนิยม 1 ตำแหน่ง' })
  decimal?: boolean;
}

export class ExportPreviewRowModel {
  @ApiProperty({
    type: 'array',
    items: { oneOf: [{ type: 'string' }, { type: 'number' }] },
  })
  cells!: (string | number)[];

  @ApiProperty({
    type: 'array',
    items: { type: 'string', nullable: true },
    description: 'สีของแต่ละช่อง: success | danger | info | warning | null',
  })
  tones!: (string | null)[];
}

export class ExportPreviewSheetModel {
  @ApiProperty()
  name!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty({ type: [ExportPreviewColumnModel] })
  columns!: ExportPreviewColumnModel[];

  @ApiProperty({ type: [ExportPreviewRowModel] })
  rows!: ExportPreviewRowModel[];
}

/** ตัวอย่างไฟล์ก่อนส่งออก — ใส่เฉพาะผู้ถูกประเมินชุดแรก ตัวเลขสรุปคิดจากทุกรายการ */
export class ExportPreviewModel {
  @ApiProperty({ enum: EXPORT_FORMATS })
  format!: ExportFormat;

  @ApiProperty({ description: 'ผู้ถูกประเมินทั้งหมดที่จะอยู่ในไฟล์จริง' })
  total!: number;

  @ApiProperty({ description: 'ผู้ถูกประเมินที่อยู่ในตัวอย่าง' })
  shown!: number;

  @ApiProperty({ description: 'บรรทัดหัวเอกสารใต้ชื่อรายงาน', type: [String] })
  heading!: string[];

  @ApiProperty({
    type: [ExportPreviewSheetModel],
    description: 'เฉพาะ xlsx (pdf = ว่าง)',
  })
  sheets!: ExportPreviewSheetModel[];

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'ไฟล์ PDF ตัวอย่าง (base64) เฉพาะ pdf',
  })
  pdf!: string | null;
}
