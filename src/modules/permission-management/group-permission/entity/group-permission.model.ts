import { ApiProperty, ApiPropertyOptional, PickType } from '@nestjs/swagger';
import { PagedResult } from '../../../../common/dto/pagination.dto';

// ---------------------------------------------------------------------------
// shared refs
// ---------------------------------------------------------------------------

// รูปแบบย่อของ relation ที่ join เข้ามา (เอาแค่ id + code + name)
export class RefModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ nullable: true })
  code!: string | null;

  @ApiProperty()
  name!: string;
}

// menu function (menu_actions) — เช่น view / create / edit / delete
export class MenuActionModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'view', description: 'รหัส action (action_code)' })
  action_code!: string;

  @ApiProperty({ nullable: true })
  description!: string | null;
}

// สมาชิก 1 คนในกลุ่ม
export class GroupMemberModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  username!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  email!: string;

  @ApiProperty({ nullable: true })
  profile_url!: string | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'เข้าร่วมกลุ่มเมื่อ',
  })
  joined_at!: Date | null;
}

// ---------------------------------------------------------------------------
// admin view — เมนู (tree) + สิทธิ์ของแต่ละเมนู ไว้ให้ admin จัดการกลุ่ม
// ---------------------------------------------------------------------------

export class GroupMenuNodeModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid', nullable: true })
  parent_id!: string | null;

  @ApiProperty()
  name!: string;

  @ApiProperty({ nullable: true })
  path!: string | null;

  @ApiProperty({ nullable: true })
  icon!: string | null;

  @ApiProperty({ nullable: true })
  sort_order!: number | null;

  @ApiProperty({
    default: true,
    description:
      'กลุ่มนี้ได้สิทธิ์เมนูนี้โดยตรงหรือไม่ (false = เป็นแค่เมนูแม่ที่ต้องมีไว้ทำ tree)',
  })
  granted!: boolean;

  @ApiProperty({ type: MenuActionModel, isArray: true })
  actions!: MenuActionModel[];

  @ApiProperty({ type: () => GroupMenuNodeModel, isArray: true })
  children!: GroupMenuNodeModel[];
}

// ขอบเขตข้อมูล 1 รายการ — จำกัดว่ากลุ่มนี้เห็น/ทำงานได้ในคณะ+ภาควิชาไหนบ้าง
export class GroupScopeModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ type: RefModel })
  faculty!: RefModel;

  @ApiProperty({ type: RefModel })
  department!: RefModel;
}

// สรุปตัวเลขของกลุ่ม — ไว้โชว์ที่หัวการ์ด
export class GroupPermissionSummaryModel {
  @ApiProperty({ description: 'จำนวนผู้ใช้ที่อยู่ในกลุ่ม' })
  total_users!: number;

  @ApiProperty({
    description: 'จำนวนเมนูที่กลุ่มเข้าถึงได้ (นับเฉพาะที่ grant ตรง ๆ)',
  })
  total_menus!: number;

  @ApiProperty({ description: 'จำนวนสิทธิ์ทั้งหมด (menu × action)' })
  total_actions!: number;

  @ApiProperty({ description: 'จำนวนขอบเขตข้อมูล (faculty × department)' })
  total_scopes!: number;
}

// 1 group permission แบบเต็ม (ใช้ทั้ง list และ by id)
export class GroupPermissionModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ nullable: true })
  description!: string | null;

  @ApiProperty({
    default: false,
    description: 'กลุ่มระบบ — แก้ได้เฉพาะ SYSTEM_MANAGER และลบไม่ได้',
  })
  is_system!: boolean;

  @ApiProperty({
    default: false,
    description: 'เห็นข้อมูลทุกภาควิชา (ตั้งได้เฉพาะ SYSTEM_MANAGER)',
  })
  is_full_access!: boolean;

  @ApiPropertyOptional({
    description:
      'ผู้เรียกแก้กลุ่มนี้ได้ไหม (ไม่นับสิทธิ์เมนู) — false เมื่อเป็นกลุ่มระบบหรือกลุ่มที่ตัวเองอยู่',
  })
  can_manage?: boolean;

  @ApiProperty({ default: true })
  is_active!: boolean;

  @ApiProperty({ type: RefModel })
  status!: RefModel;

  @ApiProperty({ type: GroupPermissionSummaryModel })
  summary!: GroupPermissionSummaryModel;

  @ApiProperty({ type: GroupMemberModel, isArray: true })
  users!: GroupMemberModel[];

  @ApiProperty({
    type: GroupMenuNodeModel,
    isArray: true,
    description:
      'เมนูของกลุ่มจัดเป็น tree → แต่ละเมนูมี actions (menu function)',
  })
  menus!: GroupMenuNodeModel[];

  @ApiProperty({
    type: GroupScopeModel,
    isArray: true,
    description: 'ขอบเขตข้อมูล (faculty + department) ที่กลุ่มนี้เข้าถึงได้',
  })
  scopes!: GroupScopeModel[];

  @ApiProperty()
  created_by!: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  created_at!: Date | null;

  @ApiProperty({ nullable: true })
  updated_by!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  updated_at!: Date | null;
}

// 1 group permission ในหน้า list — เฉพาะที่แสดง + ตัวเลขสรุป (ไม่มี users/menus/scopes)
export class GroupPermissionListItemModel extends PickType(
  GroupPermissionModel,
  [
    'id',
    'name',
    'description',
    'is_system',
    'is_full_access',
    'can_manage',
    'is_active',
    'status',
    'summary',
    'created_by',
    'created_at',
    'updated_by',
    'updated_at',
  ] as const,
) {}

export class PagedGroupPermissionModel extends PagedResult(
  GroupPermissionListItemModel,
) {}

// ---------------------------------------------------------------------------
// login view — สิทธิ์ของ user 1 คน ไว้ให้หน้าบ้าน render เมนู
// ---------------------------------------------------------------------------

export class UserMenuNodeModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid', nullable: true })
  parent_id!: string | null;

  @ApiProperty()
  name!: string;

  @ApiProperty({ nullable: true })
  path!: string | null;

  @ApiProperty({ nullable: true })
  icon!: string | null;

  @ApiProperty({ nullable: true })
  sort_order!: number | null;

  @ApiProperty({
    type: String,
    isArray: true,
    example: ['view', 'create', 'edit'],
    description: 'action ที่ทำได้บนเมนูนี้ (action_code)',
  })
  actions!: string[];

  @ApiProperty({ type: () => UserMenuNodeModel, isArray: true })
  children!: UserMenuNodeModel[];
}

// สิทธิ์แบบ flat 1 รายการ — ไว้เช็ค ACL เร็ว ๆ (path → actions)
export class UserPermissionEntryModel {
  @ApiProperty({ format: 'uuid' })
  menu_id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ nullable: true })
  path!: string | null;

  @ApiProperty({ type: String, isArray: true, example: ['view', 'edit'] })
  actions!: string[];
}

export class UserPermissionGroupModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ type: RefModel })
  status!: RefModel;
}

// ผลรวมสิทธิ์ของ user (รวมทุกกลุ่มที่สังกัด) ไว้ตอน login
export class UserDataScopeModel {
  @ApiProperty({ description: 'true = เห็นทุกภาควิชา' })
  all!: boolean;

  @ApiProperty({ type: String, isArray: true, format: 'uuid' })
  department_ids!: string[];

  @ApiProperty({ type: String, isArray: true, format: 'uuid' })
  faculty_ids!: string[];
}

export class UserPermissionModel {
  @ApiProperty({ format: 'uuid' })
  user_id!: string;

  @ApiProperty({ example: 'admin' })
  username!: string;

  @ApiProperty({
    type: UserPermissionGroupModel,
    isArray: true,
    description: 'กลุ่มสิทธิ์สถานะ ACTIVE ที่ user สังกัดอยู่',
  })
  groups!: UserPermissionGroupModel[];

  @ApiProperty({
    type: UserMenuNodeModel,
    isArray: true,
    description: 'เมนูที่เข้าถึงได้จัดเป็น tree (รวมสิทธิ์จากทุกกลุ่ม)',
  })
  menus!: UserMenuNodeModel[];

  @ApiProperty({
    type: UserPermissionEntryModel,
    isArray: true,
    description: 'สิทธิ์แบบ flat (path → actions) ไว้เช็ค ACL',
  })
  permissions!: UserPermissionEntryModel[];

  @ApiProperty({ example: 'TEACHER', description: 'รหัสชนิดผู้ใช้' })
  user_type!: string;

  @ApiProperty({
    description: 'SYSTEM_MANAGER = เห็น/ทำได้ทุกอย่าง ไม่ขึ้นกับกลุ่มสิทธิ์',
  })
  is_system_manager!: boolean;

  @ApiProperty({
    type: UserDataScopeModel,
    description: 'ขอบเขตข้อมูลวิชาการจาก group_permission_scopes',
  })
  data_scope!: UserDataScopeModel;
}
