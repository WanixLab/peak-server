import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PagedResult } from '../../../../common/dto/pagination.dto';
import { MyEvaluationsModel } from '../../evaluation/entity/my-evaluation.model';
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
  @ApiPropertyOptional({
    type: () => CandidateUserTypeModel,
    nullable: true,
    description: 'ประเภทผู้ใช้ (กลุ่ม = null)',
  })
  user_type?: CandidateUserTypeModel | null;

  @ApiProperty({ format: 'uuid', description: 'users.id' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiPropertyOptional({
    nullable: true,
    description: 'URL รูปโปรไฟล์ (null = ไม่มีรูป)',
  })
  profile_url?: string | null;

  @ApiPropertyOptional({
    description: 'จำนวนงานที่ผู้ประเมินคนนี้ส่งแล้ว',
  })
  submitted_count?: number;
}

export class AssignmentTargetCandidateModel {
  @ApiPropertyOptional({ nullable: true, description: 'URL รูปโปรไฟล์' })
  profile_url?: string | null;

  @ApiPropertyOptional({
    type: () => CandidateUserTypeModel,
    nullable: true,
    description: 'ประเภทผู้ใช้ (กลุ่ม = null)',
  })
  user_type?: CandidateUserTypeModel | null;

  @ApiProperty({ enum: TARGET_TYPES })
  type!: string;

  @ApiProperty({
    format: 'uuid',
    description: 'students.id, groups.id หรือ users.id',
  })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({
    nullable: true,
    description: 'รหัสนิสิต (เฉพาะ type=student)',
  })
  code!: string | null;

  @ApiPropertyOptional({
    description:
      'จำนวนงานที่ส่งแล้วของผู้ถูกประเมินนี้ (เฉพาะในรายละเอียดการมอบหมาย)',
  })
  submitted_count?: number;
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

  @ApiPropertyOptional({
    nullable: true,
    description: 'จำนวนวงรอบที่วางแผนไว้',
  })
  total_rounds?: number | null;

  @ApiPropertyOptional({ description: 'จำนวนวงรอบที่สร้างแล้ว' })
  round_count?: number;

  @ApiPropertyOptional({ description: 'จำนวนวงรอบที่มีผลคะแนนแล้ว' })
  scored_round_count?: number;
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

  @ApiProperty({ description: 'จำนวนผู้ถูกประเมินที่มีผลคะแนนแล้ว' })
  scored_target_count!: number;
}

export class AssignmentResultDetailModel {
  @ApiProperty({ format: 'uuid' })
  rubric_criteria_id!: string;

  @ApiProperty()
  label!: string;

  @ApiProperty({ nullable: true })
  score!: number | null;

  @ApiProperty({ nullable: true })
  max_score!: number | null;

  @ApiProperty({ nullable: true })
  weight!: number | null;
}

export class AssignmentResultScoreModel {
  @ApiProperty({ nullable: true })
  final_score!: number | null;

  @ApiProperty({ nullable: true })
  max_score!: number | null;

  @ApiProperty({ nullable: true })
  score_percent!: number | null;

  @ApiProperty({ nullable: true })
  is_passed!: boolean | null;

  @ApiProperty()
  evaluator_count!: number;

  @ApiProperty({ nullable: true })
  calculated_at!: Date | null;

  @ApiProperty({ type: [AssignmentResultDetailModel] })
  details!: AssignmentResultDetailModel[];
}

export class AssignmentResultRowModel {
  @ApiProperty({ type: AssignmentTargetCandidateModel })
  target!: AssignmentTargetCandidateModel;

  @ApiProperty({
    description: 'จำนวนงานของผู้ถูกประเมินนี้ (ผู้ประเมินทั้งหมด)',
  })
  task_count!: number;

  @ApiProperty({ description: 'จำนวนงานที่ส่งแล้ว' })
  submitted_count!: number;

  @ApiProperty({ type: AssignmentResultScoreModel, nullable: true })
  result!: AssignmentResultScoreModel | null;
}

/** ผลของผู้ถูกประเมิน 1 ราย + คำตอบของผู้ประเมินทุกคนที่ส่งแล้ว (หน้าแสดงผล) */
export class AssignmentTargetEvaluationsModel extends AssignmentResultRowModel {
  @ApiProperty({ description: 'true = ไม่ส่งชื่อผู้ประเมิน' })
  is_anonymous!: boolean;

  @ApiProperty({
    type: MyEvaluationsModel,
    description: 'คำตอบครั้งล่าสุดที่ส่งของผู้ประเมินแต่ละคน ไม่รวมร่าง',
  })
  evaluations!: MyEvaluationsModel;
}

export class EvaluatorAssignmentSummaryModel {
  @ApiProperty() total!: number;
  @ApiProperty({ description: 'กำลังเปิดประเมิน' }) active!: number;
  @ApiProperty() total_tasks!: number;
  @ApiProperty() submitted!: number;
}

export class PagedEvaluatorAssignmentModel extends PagedResult(
  EvaluatorAssignmentModel,
) {
  @ApiProperty({ type: EvaluatorAssignmentSummaryModel })
  summary!: EvaluatorAssignmentSummaryModel;
}

/** ผู้ประเมินหรือผู้ถูกประเมิน 1 รายในหน้ารายละเอียดการมอบหมาย */
export class AssignmentPersonModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: ['user', 'student', 'group'] })
  type!: 'user' | 'student' | 'group';

  @ApiProperty()
  name!: string;

  @ApiProperty({ type: String, nullable: true })
  code!: string | null;

  @ApiProperty({ type: String, nullable: true })
  profile_url!: string | null;

  @ApiProperty({ type: String, nullable: true })
  user_type_code!: string | null;
}
export class PagedAssignmentPersonModel extends PagedResult(
  AssignmentPersonModel,
) {}

export class PagedEvaluatorCandidateModel extends PagedResult(
  AssignmentEvaluatorCandidateModel,
) {}
export class PagedTargetCandidateModel extends PagedResult(
  AssignmentTargetCandidateModel,
) {}

/** ประเภทผู้ใช้ของผู้เลือกได้ ใช้ทำสี avatar */
export class CandidateUserTypeModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;
}
