import { ApiProperty } from '@nestjs/swagger';

// การเปลี่ยนแปลงระดับ field (audit_log_details)
export class AuditLogDetailModel {
  @ApiProperty({ description: 'id (BigInt → string)' })
  id!: string;

  @ApiProperty()
  field_name!: string;

  @ApiProperty({ description: 'ชื่อช่องภาษาไทย' })
  field_label!: string;

  @ApiProperty({ nullable: true })
  old_value!: string | null;

  @ApiProperty({ nullable: true })
  new_value!: string | null;
}

// ข้อมูลผู้ดำเนินการ (ดึงจากตาราง user ตาม actor_id) — ไว้แสดงประเภท/รูป
export class AuditActorUserModel {
  @ApiProperty({ nullable: true })
  profile_url!: string | null;

  @ApiProperty({ nullable: true })
  email!: string | null;

  @ApiProperty({ nullable: true })
  user_type_code!: string | null;

  @ApiProperty({ nullable: true })
  user_type_name!: string | null;
}

// 1 รายการ audit log
export class AuditLogModel {
  @ApiProperty({ description: 'id (BigInt → string)' })
  id!: string;

  @ApiProperty()
  event_code!: string;

  @ApiProperty()
  event_name!: string;

  @ApiProperty()
  module_code!: string;

  @ApiProperty({ nullable: true })
  module_name!: string | null;

  @ApiProperty({ nullable: true })
  entity_type!: string | null;

  @ApiProperty({ nullable: true })
  entity_id!: string | null;

  @ApiProperty()
  action_type!: string;

  @ApiProperty({ nullable: true })
  description!: string | null;

  @ApiProperty({ description: 'สรุปเหตุการณ์เป็นประโยคเดียว' })
  summary!: string;

  @ApiProperty({
    nullable: true,
    description: 'ชื่อของข้อมูลที่ถูกกระทำ ณ ตอนนั้น',
  })
  entity_label!: string | null;

  @ApiProperty()
  actor_type!: string;

  @ApiProperty({ nullable: true })
  actor_id!: string | null;

  @ApiProperty({ nullable: true })
  actor_name!: string | null;

  @ApiProperty()
  source_type!: string;

  @ApiProperty()
  status!: boolean;

  @ApiProperty({ enum: ['SUCCESS', 'WARNING', 'FAILED'] })
  result!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  created_at!: Date;

  @ApiProperty({ type: AuditActorUserModel, nullable: true })
  actor_user!: AuditActorUserModel | null;

  @ApiProperty({
    type: AuditLogDetailModel,
    isArray: true,
    description: 'รายการ field ที่เปลี่ยน (มีเฉพาะตอนดึงรายละเอียด)',
    required: false,
  })
  details?: AuditLogDetailModel[];
}
