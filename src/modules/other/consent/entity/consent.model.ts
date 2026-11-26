import { ApiProperty } from '@nestjs/swagger';
import { PagedResult } from '../../../../common/dto/pagination.dto';

export class ConsentTopicModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty()
  content!: string;

  @ApiProperty()
  version!: number;

  @ApiProperty()
  is_required!: boolean;

  @ApiProperty()
  is_published!: boolean;

  @ApiProperty()
  sort_order!: number;

  @ApiProperty({ description: 'ผู้ใช้ที่ยอมรับเวอร์ชันปัจจุบัน' })
  accepted_count!: number;

  @ApiProperty({ description: 'ผู้ใช้ที่ปฏิเสธเวอร์ชันปัจจุบัน' })
  declined_count!: number;

  @ApiProperty()
  created_by!: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  created_at!: Date | null;

  @ApiProperty({ nullable: true })
  updated_by!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  updated_at!: Date | null;
}

export class PagedConsentTopicModel extends PagedResult(ConsentTopicModel) {}

/** คำตอบล่าสุดของผู้ใช้ 1 คนต่อหัวข้อ 1 เรื่อง */
export class ConsentResponseModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  user_id!: string;

  @ApiProperty()
  username!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  email!: string;

  @ApiProperty({ nullable: true })
  profile_url!: string | null;

  @ApiProperty({ nullable: true })
  user_type_code!: string | null;

  @ApiProperty({ nullable: true })
  user_type_name!: string | null;

  @ApiProperty({ format: 'uuid' })
  topic_id!: string;

  @ApiProperty()
  topic_code!: string;

  @ApiProperty()
  topic_title!: string;

  @ApiProperty({ description: 'เวอร์ชันปัจจุบันของหัวข้อ' })
  topic_current_version!: number;

  @ApiProperty({ description: 'เวอร์ชันที่ผู้ใช้ตอบ' })
  topic_version!: number;

  @ApiProperty()
  is_accepted!: boolean;

  @ApiProperty({ nullable: true })
  ip_address!: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  responded_at!: Date;
}

export class PagedConsentResponseModel extends PagedResult(
  ConsentResponseModel,
) {}

/** หัวข้อที่ผู้ใช้ต้องตอบ (เวอร์ชันปัจจุบันยังไม่เคยตอบ) */
export class PendingConsentModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty()
  content!: string;

  @ApiProperty()
  version!: number;

  @ApiProperty()
  is_required!: boolean;

  @ApiProperty({
    nullable: true,
    description: 'คำตอบล่าสุดของเวอร์ชันก่อน (null = ยังไม่เคยตอบ)',
  })
  previous_accepted!: boolean | null;
}
