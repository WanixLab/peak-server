import { ApiProperty } from '@nestjs/swagger';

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

  @ApiProperty({ description: 'รหัสวิชา · ชื่อวิชา' })
  course!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  start_at!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  due_at!: Date;

  @ApiProperty()
  can_resubmit!: boolean;

  @ApiProperty()
  max_attempts!: number;

  @ApiProperty({ type: MyEvaluationFormVersionRefModel })
  form_version!: MyEvaluationFormVersionRefModel;
}

export class MyEvaluationTargetModel {
  @ApiProperty({ enum: ['student', 'group'] })
  type!: string;

  @ApiProperty({ description: 'รหัสนิสิต (กลุ่มเป็นค่าว่าง)' })
  code!: string;

  @ApiProperty()
  name!: string;
}

export class MyEvaluationEvaluatorModel {
  @ApiProperty({ format: 'uuid', description: 'users.id' })
  id!: string;

  @ApiProperty()
  name!: string;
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

export class MyEvaluationResponseModel {
  @ApiProperty()
  attempt_no!: number;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  submitted_at!: Date | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  saved_at!: Date | null;

  @ApiProperty({ type: [MyEvaluationValueModel] })
  values!: MyEvaluationValueModel[];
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
      'schema ของแต่ละ form version ที่งานใช้ (รูปแบบเดียวกับ GET /form-builder/versions/:id) + forms.description',
  })
  form_versions!: object[];
}
