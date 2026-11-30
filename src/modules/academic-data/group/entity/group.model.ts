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

  @ApiProperty({ nullable: true, description: 'URL รูปโปรไฟล์' })
  profile_url!: string | null;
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

// ---------------------------------------------------------------------------
// กลุ่มพร้อมสมาชิกในรายวิชาหนึ่ง (GET /groups/by-course/:courseId)
// ---------------------------------------------------------------------------

export class GroupMemberStudentModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  student_code!: string;

  @ApiProperty()
  name!: string;
}

export class GroupCourseMemberModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ type: GroupMemberUserModel })
  user!: GroupMemberUserModel;

  @ApiProperty({
    type: GroupMemberStudentModel,
    nullable: true,
    description: 'โปรไฟล์นักศึกษาของบัญชีนี้ — null เมื่อบัญชีไม่ใช่นักศึกษา',
  })
  student!: GroupMemberStudentModel | null;

  @ApiProperty({ type: GroupMemberRefModel, description: 'บทบาทในกลุ่ม' })
  role!: GroupMemberRefModel;

  @ApiProperty({ nullable: true })
  position!: string | null;
}

export class GroupWithMembersModel extends GroupModel {
  @ApiProperty({ type: GroupMemberRefModel, description: 'รายวิชาที่สังกัด' })
  course!: GroupMemberRefModel;

  @ApiProperty({ type: [GroupCourseMemberModel] })
  members!: GroupCourseMemberModel[];
}

export class CourseGroupsSummaryModel {
  @ApiProperty() total_groups!: number;
  @ApiProperty({ description: 'จำนวนผู้ใช้ที่อยู่ในกลุ่ม (ไม่นับซ้ำ)' })
  members_grouped!: number;
  @ApiProperty({ description: 'ขนาดกลุ่มเฉลี่ย' }) avg_size!: number;
}

export class PagedCourseGroupsModel {
  @ApiProperty({ type: () => CourseGroupRowModel, isArray: true })
  items!: CourseGroupRowModel[];
  @ApiProperty() total_count!: number;
  @ApiProperty({ type: CourseGroupsSummaryModel })
  summary!: CourseGroupsSummaryModel;
}

// ---------------------------------------------------------------------------
// ตัวอย่างสมาชิก (avatar) ของหลายกลุ่ม (GET /groups/member-previews)
// ---------------------------------------------------------------------------

export class MemberPreviewUserModel {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() username!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ nullable: true }) profile_url!: string | null;
}

export class MemberPreviewStudentModel {
  @ApiProperty() student_code!: string;
  @ApiProperty() name!: string;
}

export class MemberPreviewRoleModel {
  @ApiProperty() code!: string;
}

export class MemberPreviewModel {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ type: MemberPreviewUserModel }) user!: MemberPreviewUserModel;
  @ApiProperty({ type: MemberPreviewStudentModel, nullable: true })
  student!: MemberPreviewStudentModel | null;
  @ApiProperty({ type: MemberPreviewRoleModel }) role!: MemberPreviewRoleModel;
}

export class GroupMemberPreviewModel {
  @ApiProperty({ format: 'uuid' }) group_id!: string;
  @ApiProperty({ format: 'uuid' }) course_id!: string;
  @ApiProperty({ description: 'จำนวนสมาชิกทั้งหมดของกลุ่มในรายวิชานี้' })
  member_count!: number;
  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'number' },
    description: 'จำนวนสมาชิกแยกตามรหัสบทบาท',
  })
  role_counts!: Record<string, number>;
  @ApiProperty({
    type: [MemberPreviewModel],
    description: 'สมาชิกไม่เกิน limit คน เรียงที่ปรึกษา หัวหน้า แล้วสมาชิก',
  })
  members!: MemberPreviewModel[];
}

/** 1 แถวของหน้ากลุ่ม/ทีม — เฉพาะที่ตารางแสดง */
export class CourseGroupRowModel {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: GroupMemberRefModel }) course!: GroupMemberRefModel;
  @ApiProperty() member_count!: number;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'number' } })
  role_counts!: Record<string, number>;
  @ApiProperty({
    type: [MemberPreviewModel],
    description: 'avatar ไม่เกิน 6 คน',
  })
  members!: MemberPreviewModel[];
}
