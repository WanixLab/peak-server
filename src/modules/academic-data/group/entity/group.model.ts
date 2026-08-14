import { ApiProperty } from '@nestjs/swagger';
import { PagedResult } from '../../../../common/dto/pagination.dto';

export class GroupModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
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

export class PagedGroupModel extends PagedResult(GroupModel) {}

// ---------------------------------------------------------------------------
// สมาชิกกลุ่ม (endpoint ย่อยใต้ /groups/:id/members)
// ---------------------------------------------------------------------------

export class GroupMemberUserModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  username!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  email!: string;
}

export class GroupMemberRefModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;
}

export class GroupMemberModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ type: GroupMemberUserModel })
  user!: GroupMemberUserModel;

  @ApiProperty({ type: GroupMemberRefModel, description: 'บทบาทในกลุ่ม' })
  role!: GroupMemberRefModel;

  @ApiProperty({ type: GroupMemberRefModel, description: 'รายวิชาที่สังกัด' })
  course!: GroupMemberRefModel;

  @ApiProperty({ nullable: true })
  position!: string | null;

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

export class PagedGroupMemberModel extends PagedResult(GroupMemberModel) {}
