import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/**
 * โมเดลของหน้า "งานประเมินของฉัน" — งานที่ผู้ใช้ต้องประเมิน พร้อมคำตอบล่าสุด
 */

export class MyEvaluationFormVersionRefModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  version_no!: number;
}

export class MyEvaluationAssignmentModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty({ example: 'committee' })
  evaluation_type!: string;

  @ApiProperty({ description: 'รหัสวิชา ชื่อวิชา' })
  course!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  start_at!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  due_at!: Date;

  @ApiProperty()
  can_resubmit!: boolean;

  @ApiProperty()
  max_attempts!: number;

  @ApiPropertyOptional({
    nullable: true,
    description: 'ปิดรับการประเมินแล้ว = ส่ง/แก้ไม่ได้',
  })
  closed_at!: Date | null;

  @ApiProperty({ type: MyEvaluationFormVersionRefModel })
  form_version!: MyEvaluationFormVersionRefModel;
}

export class MyEvaluationTargetMemberModel {
  @ApiProperty({ format: 'uuid', description: 'users.id' })
  user_id!: string;

  @ApiProperty({ description: 'รหัสนิสิต (ว่างถ้าไม่ใช่นิสิต)' })
  code!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({
    example: 'LEADER',
    description: 'บทบาทในกลุ่ม (user_types.code)',
  })
  role!: string;

  @ApiProperty({ example: 'หัวหน้ากลุ่ม' })
  role_name!: string;

  @ApiProperty({ type: String, nullable: true, description: 'ตำแหน่งในกลุ่ม' })
  position!: string | null;
}

export class MyEvaluationTargetModel {
  @ApiProperty({ enum: ['student', 'group', 'user'] })
  type!: string;

  @ApiProperty({ description: 'รหัสนิสิต (กลุ่มเป็นค่าว่าง)' })
  code!: string;

  @ApiProperty()
  name!: string;

  @ApiPropertyOptional({
    type: [MyEvaluationTargetMemberModel],
    description: 'สมาชิกของกลุ่มในรายวิชาของงานประเมิน (เฉพาะเป้าหมายแบบกลุ่ม)',
  })
  members?: MyEvaluationTargetMemberModel[];

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'users.profile_url ของนิสิต (เฉพาะเป้าหมายแบบนิสิต)',
  })
  profile_url?: string | null;

  @ApiPropertyOptional({
    description: 'user_types.code ของนิสิต — ใช้เลือกสี avatar',
  })
  user_type_code?: string;
}

export class MyEvaluationEvaluatorModel {
  @ApiProperty({ format: 'uuid', description: 'users.id' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'users.profile_url',
  })
  profile_url!: string | null;

  @ApiProperty({ description: 'user_types.code — ใช้เลือกสี avatar' })
  user_type_code!: string;
}

export class MyEvaluationValueModel {
  @ApiProperty({ format: 'uuid' })
  field_id!: string;

  @ApiProperty({ nullable: true })
  value_text!: string | null;

  @ApiProperty({ type: Number, nullable: true })
  value_number!: number | null;

  @ApiProperty({ nullable: true })
  value_boolean!: boolean | null;

  @ApiProperty({ type: [String], format: 'uuid' })
  option_ids!: string[];
}

export class MyEvaluationLevelScoreModel {
  @ApiProperty({ format: 'uuid' })
  rubric_criteria_id!: string;

  @ApiProperty({ format: 'uuid' })
  rubric_level_id!: string;
}

export class MyEvaluationResponseModel {
  @ApiProperty()
  attempt_no!: number;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  submitted_at!: Date | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  saved_at!: Date | null;

  @ApiProperty({ type: [MyEvaluationValueModel] })
  values!: MyEvaluationValueModel[];

  @ApiProperty({ type: [MyEvaluationLevelScoreModel] })
  level_scores!: MyEvaluationLevelScoreModel[];
}

export class MyEvaluationTaskModel {
  @ApiProperty({ format: 'uuid', description: 'evaluation_tasks.id' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  assignment_match_id!: string;

  @ApiProperty({ type: MyEvaluationAssignmentModel })
  assignment!: MyEvaluationAssignmentModel;

  @ApiProperty({ type: MyEvaluationTargetModel })
  target!: MyEvaluationTargetModel;

  @ApiProperty({ type: MyEvaluationEvaluatorModel })
  evaluator!: MyEvaluationEvaluatorModel;

  @ApiProperty({
    description:
      'จำนวนครั้งที่ส่งไปแล้ว — ส่งซ้ำได้เมื่อ assignment.can_resubmit และยังน้อยกว่า max_attempts',
  })
  submitted_count!: number;

  @ApiProperty({
    description:
      'อยู่ในรายชื่อผู้ประเมินของงานนี้หรือไม่ — ผู้ดูแลระบบเห็นงานของทุกคน แต่ประเมินได้เฉพาะงานที่ตัวเองเป็นผู้ประเมิน',
  })
  is_mine!: boolean;

  @ApiProperty({
    type: [String],
    format: 'uuid',
    description:
      'ช่องที่เป็นหัวข้อของผู้ประเมินคนอื่น (แบ่งหัวข้อ) — ไม่ต้องแสดง',
  })
  hidden_field_ids!: string[];

  @ApiProperty({
    type: [String],
    format: 'uuid',
    description:
      'เกณฑ์ (rubric_criteria.id) ที่ผู้ประเมินต้องเลือกระดับเอง — ว่าง = rubric แบบ FIELD คิดคะแนนจากคำตอบ',
  })
  level_criteria_ids!: string[];

  @ApiProperty({
    type: MyEvaluationResponseModel,
    nullable: true,
    description: 'คำตอบล่าสุด (null = ยังไม่เริ่ม)',
  })
  response!: MyEvaluationResponseModel | null;
}

export class MyEvaluationsModel {
  @ApiProperty({ type: [MyEvaluationTaskModel] })
  tasks!: MyEvaluationTaskModel[];

  @ApiProperty({
    type: 'array',
    items: { type: 'object' },
    description:
      'schema ของแต่ละ form version ที่งานใช้ — โครงเดียวกับ GET /form-builder/versions/:id แต่มีเฉพาะส่วนที่ใช้สร้างฟอร์ม (ไม่มีคอลัมน์ audit) และ rubrics มีเฉพาะฟอร์มของงานแบบเลือกระดับ',
  })
  form_versions!: object[];
}

export class MyEvaluationsSummaryModel {
  @ApiProperty() all!: number;
  @ApiProperty() pending!: number;
  @ApiProperty() draft!: number;
  @ApiProperty() submitted!: number;
}

export class MyEvaluationsFilterOptionsModel {
  @ApiProperty({ type: [String] }) evaluation_types!: string[];
  @ApiProperty({ description: '[{ id, label }]' })
  courses!: { id: string; label: string }[];
}

/** หน้าหนึ่งของ "งานประเมินของฉัน" */
export class PagedMyEvaluationsModel extends MyEvaluationsModel {
  @ApiProperty() total_count!: number;
  @ApiProperty({ type: MyEvaluationsSummaryModel })
  summary!: MyEvaluationsSummaryModel;
  @ApiProperty({ type: MyEvaluationsFilterOptionsModel })
  filter_options!: MyEvaluationsFilterOptionsModel;

  @ApiProperty({
    description:
      'ผู้ใช้ดูงานของทุกคนได้ (ADMIN / SYSTEM_MANAGER) — ใช้ตัดสินว่าจะแสดงสวิตช์ "ดูของทุกคน"',
  })
  can_see_all!: boolean;
}
