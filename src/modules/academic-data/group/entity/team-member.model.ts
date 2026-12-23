import { ApiProperty } from '@nestjs/swagger';

export class TeamMemberModel {
  @ApiProperty({ format: 'uuid' }) user_id!: string;
  @ApiProperty({ description: 'รหัสนักศึกษา (ว่างถ้าไม่ใช่นักศึกษา)' })
  code!: string;
  @ApiProperty() username!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: String, nullable: true }) profile_url!: string | null;
  @ApiProperty({ example: 'LEADER' }) role!: string;
  @ApiProperty() role_name!: string;
  @ApiProperty({ type: String, nullable: true }) position!: string | null;
}

export class TeamRoleModel {
  @ApiProperty() code!: string;
  @ApiProperty() name!: string;
}

export class PagedTeamMembersModel {
  @ApiProperty({ type: [TeamMemberModel] }) items!: TeamMemberModel[];
  @ApiProperty({ description: 'จำนวนที่ตรงกับตัวกรอง' }) total_count!: number;
  @ApiProperty({ description: 'จำนวนสมาชิกทั้งหมดก่อนกรอง' })
  member_count!: number;
  @ApiProperty({ type: [TeamRoleModel], description: 'บทบาทที่มีในทีม' })
  roles!: TeamRoleModel[];
}
