import { ApiProperty } from '@nestjs/swagger';
import { PagedResult } from '../../../../common/dto/pagination.dto';
import {
  EVALUATION_TYPES,
  TARGET_TYPES,
} from '../dto/create-evaluator-assignment.dto';

/**
 * โมเดลของหน้า "มอบหมายงานประเมินใหม่" — ส่งเฉพาะฟิลด์ที่ wizard ใช้จริง
 */

// ---------------------------------------------------------------------------
// GET /evaluator-assignment/options — แบบฟอร์ม + เกณฑ์ให้คะแนน
// ---------------------------------------------------------------------------

export class AssignmentCriterionOptionModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  label!: string;

  @ApiProperty({
    format: 'uuid',
    nullable: true,
    description: 'ช่องบนแบบฟอร์มที่ผูกไว้',
  })
  field_id!: string | null;
}

export class AssignmentRubricOptionModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ example: 'weighted' })
  formula_type!: string;

  @ApiProperty({
    enum: ['FIELD', 'LEVEL'],
    description: 'FIELD = คะแนนจากคำตอบ, LEVEL = ผู้ประเมินเลือกระดับ',
  })
  scoring_mode!: string;

  @ApiProperty({ type: Number, nullable: true })
  pass_threshold!: number | null;

  @ApiProperty({ type: [AssignmentCriterionOptionModel] })
  criteria!: AssignmentCriterionOptionModel[];
}

export class AssignmentFormOptionModel {
  @ApiProperty({ format: 'uuid', description: 'forms.id' })
  id!: string;

  @ApiProperty({
    format: 'uuid',
    description: 'เวอร์ชันล่าสุดที่เผยแพร่ — ใช้ตอนสร้างการมอบหมาย',
  })
  form_version_id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ description: 'จำนวนช่องที่ให้คะแนนได้บนเวอร์ชันนี้' })
  scorable_field_count!: number;

  @ApiProperty({ type: [AssignmentRubricOptionModel] })
  rubrics!: AssignmentRubricOptionModel[];
}

// ---------------------------------------------------------------------------
// GET /evaluator-assignment/candidates — ผู้ประเมิน / ผู้ถูกประเมิน
// ---------------------------------------------------------------------------

export class AssignmentEvaluatorCandidateModel {
  @ApiProperty({ format: 'uuid', description: 'users.id' })
  id!: string;

  @ApiProperty()
  name!: string;
}

export class AssignmentTargetCandidateModel {
  @ApiProperty({ enum: TARGET_TYPES })
  type!: string;

  @ApiProperty({ format: 'uuid', description: 'students.id หรือ groups.id' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({
    nullable: true,
    description: 'รหัสนิสิต (เฉพาะ type=student)',
  })
  code!: string | null;
}

export class AssignmentCandidatesModel {
  @ApiProperty({ type: [AssignmentEvaluatorCandidateModel] })
  evaluators!: AssignmentEvaluatorCandidateModel[];

  @ApiProperty({ type: [AssignmentTargetCandidateModel] })
  targets!: AssignmentTargetCandidateModel[];
}

// ---------------------------------------------------------------------------
// POST /evaluator-assignment — ผลการสร้าง
// ---------------------------------------------------------------------------

export const ASSIGNMENT_STATES = ['scheduled', 'active', 'closed'] as const;
export type AssignmentState = (typeof ASSIGNMENT_STATES)[number];

export class CreatedEvaluatorAssignmentModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty({
    enum: ASSIGNMENT_STATES,
    description: 'คำนวณจาก start_at / due_at',
  })
  status!: AssignmentState;

  @ApiProperty({
    description: 'จำนวนงานประเมินที่สร้าง (ผู้ประเมิน × ผู้ถูกประเมิน)',
  })
  task_count!: number;
}

// ---------------------------------------------------------------------------
// GET /evaluator-assignment — รายการการมอบหมาย (การ์ด + กล่องรายละเอียด)
// ---------------------------------------------------------------------------

export class AssignmentCourseRefModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  course_code!: string;

  @ApiProperty()
  name!: string;
}

export class AssignmentFormRefModel {
  @ApiProperty({ format: 'uuid', description: 'forms.id' })
  id!: string;

  @ApiProperty()
  name!: string;
}

export class AssignmentRubricRefModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ example: 'weighted' })
  formula_type!: string;

  @ApiProperty({
    enum: ['FIELD', 'LEVEL'],
    description: 'FIELD = คะแนนจากคำตอบ, LEVEL = ผู้ประเมินเลือกระดับ',
  })
  scoring_mode!: string;

  @ApiProperty({ type: Number, nullable: true })
  pass_threshold!: number | null;
}

export class AssignmentTopicSplitModel {
  @ApiProperty({ format: 'uuid', description: 'users.id' })
  evaluator_user_id!: string;

  @ApiProperty()
  evaluator_name!: string;

  @ApiProperty({ type: [String], description: 'ชื่อหัวข้อที่รับผิดชอบ' })
  topics!: string[];
}

export class AssignmentSeriesRefModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;
}

export class EvaluatorAssignmentModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty({ nullable: true })
  description!: string | null;

  @ApiProperty({ enum: EVALUATION_TYPES })
  evaluation_type!: string;

  @ApiProperty({
    enum: ASSIGNMENT_STATES,
    description: 'คำนวณจาก start_at / due_at',
  })
  status!: AssignmentState;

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
    type: AssignmentSeriesRefModel,
    nullable: true,
    description: 'ชุดการประเมินที่งานนี้เป็นวงรอบหนึ่ง (null = งานเดี่ยว)',
  })
  series!: AssignmentSeriesRefModel | null;

  @ApiProperty({ nullable: true })
  round_no!: number | null;

  @ApiProperty({ nullable: true })
  weight!: number | null;

  @ApiProperty({ type: AssignmentCourseRefModel })
  course!: AssignmentCourseRefModel;

  @ApiProperty({ type: AssignmentFormRefModel })
  form!: AssignmentFormRefModel;

  @ApiProperty({
    type: AssignmentRubricRefModel,
    nullable: true,
    description: 'เกณฑ์ที่ใช้ (อ่านจากหัวข้อที่ผู้ประเมินได้รับ)',
  })
  rubric!: AssignmentRubricRefModel | null;

  @ApiProperty({ type: [AssignmentEvaluatorCandidateModel] })
  evaluators!: AssignmentEvaluatorCandidateModel[];

  @ApiProperty({ type: [AssignmentTargetCandidateModel] })
  targets!: AssignmentTargetCandidateModel[];

  @ApiProperty({
    type: [AssignmentTopicSplitModel],
    description:
      'เฉพาะผู้ประเมินที่ได้รับบางหัวข้อ — คนที่ไม่อยู่ในนี้ให้คะแนนทุกหัวข้อ',
  })
  topic_split!: AssignmentTopicSplitModel[];

  @ApiProperty({ description: 'จำนวนงานประเมินทั้งหมด' })
  task_count!: number;

  @ApiProperty({ description: 'จำนวนงานที่ส่งแล้ว' })
  submitted_count!: number;
}

export class PagedEvaluatorAssignmentModel extends PagedResult(
  EvaluatorAssignmentModel,
) {}
