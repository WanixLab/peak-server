import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PagedResult } from '../../../../common/dto/pagination.dto';

// รูปแบบย่อของ relation ที่ join เข้ามา (เอาแค่ id + name)
export class RefModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ nullable: true })
  code!: string | null;

  @ApiProperty()
  name!: string;
}

/** ประเภทผู้ใช้ + kind (USER = ประเภทหลัก, GROUP_ROLE = บทบาทในกลุ่ม, SYSTEM) */
export class UserTypeRefModel extends RefModel {
  @ApiProperty({ enum: ['USER', 'GROUP_ROLE', 'SYSTEM'] })
  kind!: string;
}

export class UserModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ type: RefModel })
  status!: RefModel;

  @ApiProperty({ type: UserTypeRefModel })
  user_type!: UserTypeRefModel;

  @ApiPropertyOptional({
    description: 'ผู้เรียกจัดการบัญชีนี้ได้ไหมตามลำดับอำนาจ (ไม่นับสิทธิ์เมนู)',
  })
  can_manage?: boolean;

  @ApiProperty()
  username!: string;

  @ApiProperty({ nullable: true })
  profile_url!: string | null;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  email!: string;

  @ApiProperty({ default: 0 })
  failed_login_attempts!: number;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  locked_until!: Date | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  last_login_at!: Date | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  password_changed_at!: Date | null;

  @ApiProperty({ default: false })
  must_change_password!: boolean;

  @ApiProperty({ default: true })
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

export class PagedUserModel extends PagedResult(UserModel) {}
