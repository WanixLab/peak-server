import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

// tree ไม่แบ่งหน้า (แคตตาล็อกเมนูมีไม่มาก และตัดหน้าแล้ว tree จะขาด)
export class MenuTreeDto {
  @ApiPropertyOptional({
    description:
      'คำค้นหา (ค้นใน name และ path) — เมนูแม่ของรายการที่ตรงจะติดมาด้วยเสมอ',
  })
  @IsOptional()
  @IsString()
  keyword?: string;
}
