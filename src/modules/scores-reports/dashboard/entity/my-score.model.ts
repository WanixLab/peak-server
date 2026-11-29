import { ApiProperty } from '@nestjs/swagger';

/**
 * โมเดลของหน้า "ผลการประเมินของฉัน" (score/my-scores)
 * — ผลที่ตัวฉันถูกประเมินรายคน และผลของกลุ่มที่ฉันเป็นสมาชิก
 */

export class MyScoreTargetOptionModel {
  @ApiProperty({
    format: 'uuid',
    description:
      'students.id หรือ groups.id — ใช้จับคู่กับ items[].target.entity_id',
  })
  entity_id!: string;

  @ApiProperty({ enum: ['student', 'group', 'user'] })
  type!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ description: 'รหัสนิสิต หรือรหัสวิชาของกลุ่ม' })
  code!: string;
}

export class MyScoreStatusModel {
  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;
}

export class MyScoreCourseModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  course_code!: string;

  @ApiProperty()
  name!: string;
}

/** เกณฑ์ 1 ข้อของ rubric (form-management: rubric_criteria) */
export class MyScoreRubricCriterionModel {
  @ApiProperty({ format: 'uuid', description: 'rubric_criteria.id' })
  id!: string;

  @ApiProperty()
  label!: string;

  @ApiProperty({ description: 'น้ำหนัก (%) ของเกณฑ์' })
  weight!: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'คะแนนเต็ม — max_score ของช่องที่ผูกไว้ หรือคะแนนสูงสุดของระดับในเกณฑ์',
  })
  max_score!: number | null;
}

/** rubric ที่ใช้คิดคะแนนของงาน (form-management: rubrics) — ตัวเดียวกับที่ใช้คิดคะแนนตอนส่ง */
export class MyScoreRubricModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({
    enum: ['sum', 'average', 'weighted_sum', 'weighted_average'],
  })
  formula_type!: string;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'เกณฑ์ผ่าน (%) — null เมื่อไม่ได้ตั้ง',
  })
  pass_threshold!: number | null;

  @ApiProperty({ type: [MyScoreRubricCriterionModel] })
  criteria!: MyScoreRubricCriterionModel[];
}

/** คะแนนของเกณฑ์ 1 ข้อ (ของผู้ประเมิน 1 คน หรือค่าเฉลี่ยของทุกคน) */
export class MyScoreCriterionScoreModel {
  @ApiProperty({ format: 'uuid', description: 'rubric_criteria.id' })
  criteria_id!: string;

  @ApiProperty()
  raw!: number;

  @ApiProperty()
  max!: number;

  @ApiProperty({ description: 'น้ำหนัก (%) ของเกณฑ์' })
  weight!: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'raw / max x weight — null เมื่อคะแนนเต็มเป็น 0',
  })
  weighted!: number | null;
}

export class MyScoreAssignmentModel {
  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'null = ยังไม่ประกาศผล (result และคะแนนรายผู้ประเมินเป็น null)',
  })
  results_released_at!: Date | null;

  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty({ nullable: true })
  description!: string | null;

  @ApiProperty({ example: 'committee' })
  evaluation_type!: string;

  @ApiProperty({
    enum: ['upcoming', 'open', 'closed'],
    description: 'ช่วงเวลาเทียบกับตอนนี้ (start_at / due_at)',
  })
  period!: string;

  @ApiProperty({ type: MyScoreStatusModel })
  status!: MyScoreStatusModel;

  @ApiProperty({ type: MyScoreCourseModel })
  course!: MyScoreCourseModel;

  @ApiProperty({ type: String, format: 'date-time' })
  start_at!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  due_at!: Date;

  @ApiProperty()
  is_anonymous!: boolean;

  @ApiProperty()
  can_resubmit!: boolean;

  @ApiProperty()
  max_attempts!: number;

  @ApiProperty({
    description: 'แบบฟอร์มมี rubric ที่มีเกณฑ์ให้คะแนนหรือไม่',
  })
  has_scoring!: boolean;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'เกณฑ์ผ่าน (%) — เท่ากับ rubric.pass_threshold',
  })
  pass_threshold!: number | null;

  @ApiProperty({
    type: MyScoreRubricModel,
    nullable: true,
    description: 'null = แบบฟอร์มไม่มี rubric ที่มีเกณฑ์ให้คะแนน',
  })
  rubric!: MyScoreRubricModel | null;
}

export class MyScoreTargetModel {
  @ApiProperty({ format: 'uuid', description: 'assignment_targets.id' })
  id!: string;

  @ApiProperty({ format: 'uuid', description: 'students.id หรือ groups.id' })
  entity_id!: string;

  @ApiProperty({ enum: ['student', 'group', 'user'] })
  type!: string;
}

export class MyScoreValueModel {
  @ApiProperty()
  raw!: number;

  @ApiProperty()
  max!: number;

  @ApiProperty({ description: 'เปอร์เซ็นต์ (ทศนิยม 2 ตำแหน่ง)' })
  percent!: number;

  @ApiProperty({
    type: Boolean,
    nullable: true,
    description: 'ผ่านเกณฑ์ของ rubric — null เมื่อไม่ได้ตั้งเกณฑ์',
  })
  is_passed!: boolean | null;

  @ApiProperty({ type: [MyScoreCriterionScoreModel] })
  criteria!: MyScoreCriterionScoreModel[];

  @ApiProperty({
    enum: ['stored', 'calculated'],
    description:
      'stored = คะแนนที่บันทึกไว้ตอนส่ง / calculated = คำตอบเก่าที่ยังไม่มีคะแนนในระบบ คิดใหม่ตาม rubric',
  })
  source!: string;
}

export class MyScoreResultModel {
  @ApiProperty({ type: Number, nullable: true })
  final_score!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  max_score!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  score_percent!: number | null;

  @ApiProperty({ description: 'จำนวนผู้ประเมินที่ส่งแล้ว' })
  evaluator_count!: number;

  @ApiProperty({ nullable: true })
  is_passed!: boolean | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  calculated_at!: Date | null;

  @ApiProperty({
    enum: ['result', 'responses'],
    description:
      'result = จากตาราง evaluation_results / responses = เฉลี่ยรายเกณฑ์จากคำตอบที่ส่งแล้วแล้วคิดตามสูตรของ rubric (ยังไม่มีผลรวม)',
  })
  source!: string;

  @ApiProperty({
    type: [MyScoreCriterionScoreModel],
    description: 'คะแนนรายเกณฑ์ (เฉลี่ยจากผู้ประเมินทุกคน)',
  })
  criteria!: MyScoreCriterionScoreModel[];
}

export class MyScoreEvaluatorModel {
  @ApiProperty({ format: 'uuid', description: 'assignment_matches.id' })
  match_id!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'ชื่อผู้ประเมิน (null เมื่องานไม่เปิดเผยผู้ประเมิน)',
  })
  name!: string | null;

  @ApiProperty({ type: MyScoreStatusModel, nullable: true })
  task_status!: MyScoreStatusModel | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  submitted_at!: Date | null;

  @ApiProperty({ type: MyScoreValueModel, nullable: true })
  score!: MyScoreValueModel | null;
}

export class MyScoreItemModel {
  @ApiProperty({ type: MyScoreAssignmentModel })
  assignment!: MyScoreAssignmentModel;

  @ApiProperty({ type: MyScoreTargetModel })
  target!: MyScoreTargetModel;

  @ApiProperty({
    type: MyScoreResultModel,
    nullable: true,
    description: 'null = ยังไม่มีผู้ประเมินส่งคะแนน',
  })
  result!: MyScoreResultModel | null;

  @ApiProperty({ type: [MyScoreEvaluatorModel] })
  evaluators!: MyScoreEvaluatorModel[];
}

export class MyScoresModel {
  @ApiProperty({
    type: [MyScoreTargetOptionModel],
    description:
      'ตัวเลือก "กำลังดูผลของ" — ตัวฉัน (ถ้าเป็นนิสิต) ตามด้วยกลุ่มที่เป็นสมาชิก',
  })
  targets!: MyScoreTargetOptionModel[];

  @ApiProperty({ type: [MyScoreItemModel] })
  items!: MyScoreItemModel[];
}
