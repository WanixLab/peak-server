import { ApiProperty } from '@nestjs/swagger';

export class StatusModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'ACTIVE', description: 'รหัสสถานะ (unique)' })
  code!: string;

  @ApiProperty({ example: 'Active' })
  name!: string;

  @ApiProperty({ nullable: true })
  description!: string | null;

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

/** Minimal option for status dropdowns. */
export class StatusOptionModel {
  @ApiProperty({ example: 'ACTIVE' })
  code!: string;

  @ApiProperty({ example: 'Active' })
  name!: string;
}
