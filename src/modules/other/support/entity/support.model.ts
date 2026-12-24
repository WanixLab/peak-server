import { ApiProperty } from '@nestjs/swagger';
import { PagedResult } from '../../../../common/dto/pagination.dto';

export class SupportChannelModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'EMAIL' })
  code!: string;

  @ApiProperty({ enum: ['EMAIL', 'PHONE', 'LINK'] })
  type!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty({ description: 'อีเมล เบอร์โทร หรือ URL ตาม type' })
  value!: string;

  @ApiProperty({ type: String, nullable: true })
  description!: string | null;

  @ApiProperty({ type: String, nullable: true })
  availability!: string | null;
}

export class SupportRequestReceiptModel {
  @ApiProperty({ example: 'HELP-000001' })
  request_no!: string;
}

/** ช่องทางติดต่อพร้อมข้อมูลที่ผู้ดูแลใช้ */
export class SupportChannelAdminModel extends SupportChannelModel {
  @ApiProperty()
  sort_order!: number;

  @ApiProperty()
  is_published!: boolean;

  @ApiProperty({ type: String, nullable: true })
  updated_by!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  updated_at!: Date | null;
}

export class PagedSupportChannelModel extends PagedResult(
  SupportChannelAdminModel,
) {}

export class SupportRequestModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'HELP-000001' })
  request_no!: string;

  @ApiProperty()
  issue_type!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  email!: string;

  @ApiProperty({ type: String, nullable: true })
  username!: string | null;

  @ApiProperty()
  details!: string;

  @ApiProperty({ enum: ['NEW', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'] })
  status!: string;

  @ApiProperty({ type: String, nullable: true })
  resolution_note!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  resolved_at!: Date | null;

  @ApiProperty({ type: String, format: 'date-time' })
  created_at!: Date;

  @ApiProperty({ type: String, nullable: true })
  updated_by!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  updated_at!: Date | null;
}

export class SupportRequestCountsModel {
  @ApiProperty()
  NEW!: number;

  @ApiProperty()
  IN_PROGRESS!: number;

  @ApiProperty()
  RESOLVED!: number;

  @ApiProperty()
  CLOSED!: number;
}

export class PagedSupportRequestModel extends PagedResult(SupportRequestModel) {
  @ApiProperty({
    type: SupportRequestCountsModel,
    description: 'จำนวนคำขอทั้งหมดแยกตามสถานะ (ไม่ขึ้นกับตัวกรอง)',
  })
  counts!: SupportRequestCountsModel;
}
