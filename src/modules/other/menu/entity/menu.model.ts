import { ApiProperty, OmitType } from '@nestjs/swagger';

// เมนูแม่แบบย่อ — null เมื่อเป็นเมนูระดับบนสุด
export class ParentMenuRefModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ nullable: true })
  path!: string | null;
}

export class MenuModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid', nullable: true })
  parent_id!: string | null;

  @ApiProperty({ type: ParentMenuRefModel, nullable: true })
  parent!: ParentMenuRefModel | null;

  @ApiProperty()
  name!: string;

  @ApiProperty({ nullable: true, description: 'path ของหน้าบ้าน' })
  path!: string | null;

  @ApiProperty({ nullable: true })
  icon!: string | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'ลำดับการแสดงผล (น้อยไปมาก, null ไปท้ายสุด)',
  })
  sort_order!: number | null;

  @ApiProperty()
  is_active!: boolean;

  @ApiProperty()
  created_by!: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  created_at!: Date | null;

  @ApiProperty({ nullable: true })
  updated_by!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  updated_at!: Date | null;
}

// เมนูแบบ tree — เมนูหลักหนึ่งตัวพร้อมเมนูย่อยของตัวเองใน children
// (ไม่มีฟิลด์ parent เพราะโครงสร้างบอกความสัมพันธ์อยู่แล้ว)
export class MenuTreeNodeModel extends OmitType(MenuModel, [
  'parent',
] as const) {
  @ApiProperty({
    type: () => [MenuTreeNodeModel],
    description: 'เมนูย่อย (array ว่างถ้าไม่มีเมนูย่อย)',
  })
  children!: MenuTreeNodeModel[];
}
