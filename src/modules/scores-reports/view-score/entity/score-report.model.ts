import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PagedResult } from '../../../../common/dto/pagination.dto';

/**
 * โมเดลรายงานคะแนน — ใช้ร่วมกันทั้งหน้า "คะแนนของฉัน", "ดูผลคะแนน",
 * "ส่งออกรายงาน" และ "แดชบอร์ด"
 * โครงสร้างไล่ตามความสัมพันธ์ใน DB:
 * evaluation_assignments -> assignment_matches -> evaluation_tasks -> evaluation_responses
 * และผลสรุปต่อเป้าหมายจาก evaluation_results
 */

export class ReportStatusModel {
  @ApiProperty()
  id!: string;

  @ApiProperty({ example: 'ACTIVE' })
  code!: string;

  @ApiProperty()
  name!: string;
}

export class ReportFacultyModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;
}

export class ReportDepartmentModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  faculty_id!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ type: ReportFacultyModel })
  faculty!: ReportFacultyModel;
}

export class ReportCourseModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  status_id!: string;

  @ApiProperty({ format: 'uuid' })
  department_id!: string;

  @ApiProperty()
  course_code!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ enum: ['INDIVIDUAL', 'GROUP', 'BOTH'] })
  assessment_type!: string;

  @ApiProperty({ type: ReportDepartmentModel })
  department!: ReportDepartmentModel;
}

export class ReportUserModel {
  @ApiProperty({ description: 'ว่างเมื่อเป็นการประเมินแบบไม่เปิดเผยตัวตน' })
  id!: string;

  @ApiProperty()
  username!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ type: String, nullable: true })
  profile_url!: string | null;
}

export class ReportFieldOptionModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  label!: string;
}

export class ReportFieldModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  label!: string;

  @ApiProperty({
    enum: [
      'TEXT',
      'NUMBER',
      'CHOICE',
      'MULTIPLE_CHOICE',
      'BOOLEAN',
      'DATE',
      'DATETIME',
    ],
  })
  type!: string;

  @ApiPropertyOptional({ type: [ReportFieldOptionModel] })
  options?: ReportFieldOptionModel[];
}

export class ReportAnswerModel {
  @ApiProperty({ format: 'uuid' })
  field_id!: string;

  @ApiProperty({
    description:
      'ข้อความ / ตัวเลข / ใช่-ไม่ใช่ / id ตัวเลือก (เลือกได้หลายตัว = array)',
    nullable: true,
    oneOf: [
      { type: 'string' },
      { type: 'number' },
      { type: 'boolean' },
      { type: 'array', items: { type: 'string' } },
    ],
  })
  value!: string | number | boolean | string[] | null;
}

export class ReportResponseModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ type: ReportStatusModel })
  status!: ReportStatusModel;

  @ApiProperty({ format: 'uuid' })
  evaluation_task_id!: string;

  @ApiProperty()
  attempt_no!: number;

  @ApiProperty({ type: [ReportAnswerModel] })
  answers!: ReportAnswerModel[];

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  started_at!: Date | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  submitted_at!: Date | null;

  @ApiProperty({ type: Number, nullable: true })
  total_score!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  max_score!: number | null;

  @ApiProperty({ type: Number, nullable: true, description: '0–100' })
  score_percent!: number | null;

  @ApiProperty({ type: Boolean, nullable: true })
  is_passed!: boolean | null;
}

export class ReportTaskModel {
  @ApiProperty({ description: 'evaluation_tasks.id (ว่างถ้ายังไม่สร้าง task)' })
  id!: string;

  @ApiProperty({
    type: ReportStatusModel,
    description: 'PENDING / IN_PROGRESS / COMPLETED',
  })
  status!: ReportStatusModel;

  @ApiProperty({ format: 'uuid' })
  assignment_match_id!: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  started_at!: Date | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  completed_at!: Date | null;

  @ApiProperty({
    type: ReportResponseModel,
    nullable: true,
    description: 'คำตอบล่าสุดที่ส่งแล้วเท่านั้น (ฉบับร่างไม่ส่งออกมา)',
  })
  latest_response!: ReportResponseModel | null;
}

export class ReportEvaluatorModel {
  @ApiProperty()
  id!: string;

  @ApiProperty({ format: 'uuid' })
  assignment_id!: string;

  @ApiProperty()
  user_id!: string;

  @ApiProperty({ type: ReportUserModel })
  user!: ReportUserModel;
}

export class ReportMatchModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  assignment_id!: string;

  @ApiProperty()
  assignment_evaluator_id!: string;

  @ApiProperty({ format: 'uuid' })
  assignment_target_id!: string;

  @ApiProperty({ type: ReportEvaluatorModel })
  evaluator!: ReportEvaluatorModel;

  @ApiProperty({ type: ReportTaskModel })
  task!: ReportTaskModel;
}

export class PagedReportMatchesModel extends PagedResult(ReportMatchModel) {}

export class ReportTargetModel {
  @ApiProperty({ format: 'uuid', description: 'assignment_targets.id' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  assignment_id!: string;

  @ApiProperty({ enum: ['STUDENT', 'GROUP'] })
  target_type!: string;

  @ApiProperty({ type: String, nullable: true })
  student_id!: string | null;

  @ApiProperty({ type: String, nullable: true })
  group_id!: string | null;

  @ApiProperty({
    description:
      'students.id หรือ groups.id — ใช้จับคู่เป้าหมายเดียวกันข้ามงาน',
  })
  entity_id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty({ type: String, nullable: true })
  user_id!: string | null;

  @ApiProperty({ type: [String] })
  member_user_ids!: string[];

  @ApiProperty({
    type: () => [ReportMemberModel],
    description: 'สมาชิกของกลุ่มในวิชานี้ (ว่างเมื่อผู้ถูกประเมินเป็นรายบุคคล)',
  })
  members!: ReportMemberModel[];
}

export class ReportMemberModel {
  @ApiProperty({ format: 'uuid' })
  user_id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ type: String, nullable: true, description: 'รหัสนักศึกษา' })
  student_code!: string | null;

  @ApiProperty({ type: String, nullable: true, description: 'บทบาทในกลุ่ม' })
  role!: string | null;

  @ApiProperty({ type: String, nullable: true, description: 'ตำแหน่งในทีม' })
  position!: string | null;
}

export class ReportResultModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  assignment_id!: string;

  @ApiProperty({ format: 'uuid' })
  assignment_target_id!: string;

  @ApiProperty({ type: Number, nullable: true })
  final_score!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  max_score!: number | null;

  @ApiProperty({ type: Number, nullable: true, description: '0–100' })
  score_percent!: number | null;

  @ApiProperty()
  evaluator_count!: number;

  @ApiProperty({ type: Boolean, nullable: true })
  is_passed!: boolean | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  calculated_at!: Date | null;
}

export class ReportTermModel {
  @ApiProperty({ example: 2026 })
  academic_year!: number;

  @ApiProperty({ example: 'ภาคเรียนที่ 1' })
  semester!: string;

  @ApiProperty({
    description:
      'true = วันเริ่มงานไม่อยู่ในช่วงของภาคไหน จึงใช้ภาคที่ใกล้ที่สุดแทน',
  })
  is_estimated!: boolean;
}

export class ReportSeriesModel {
  @ApiProperty({ format: 'uuid', description: 'evaluation_series.id' })
  id!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ enum: ['SUM', 'AVERAGE', 'WEIGHTED_SUM', 'WEIGHTED'] })
  score_method!: string;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'จำนวนครั้งที่วางแผนไว้ (null = ไม่กำหนด)',
  })
  total_rounds!: number | null;

  @ApiProperty({ description: 'งานนี้เป็นครั้งที่เท่าไร' })
  round_no!: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'น้ำหนักของครั้งนี้ (ใช้กับ WEIGHTED)',
  })
  weight!: number | null;
}

export class ReportAssignmentModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({
    type: ReportStatusModel,
    description: 'SCHEDULED / ACTIVE / CLOSED (คำนวณจากเวลาเริ่ม–ครบกำหนด)',
  })
  status!: ReportStatusModel;

  @ApiProperty({ format: 'uuid' })
  form_version_id!: string;

  @ApiProperty({ description: 'แบบฟอร์มมีเกณฑ์คิดคะแนนหรือไม่' })
  has_scoring!: boolean;

  @ApiProperty({ type: [ReportFieldModel] })
  fields!: ReportFieldModel[];

  @ApiProperty({ format: 'uuid' })
  course_id!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty()
  description!: string;

  @ApiProperty({ example: 'PEER' })
  evaluation_type!: string;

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
    type: Number,
    nullable: true,
    description: 'เกณฑ์ผ่าน (%) จาก rubric ของแบบฟอร์ม',
  })
  pass_threshold!: number | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  closed_at!: Date | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'null = ยังไม่ประกาศผล',
  })
  results_released_at!: Date | null;

  @ApiProperty({
    type: ReportTermModel,
    nullable: true,
    description: 'ภาคการศึกษาที่วันเริ่มงานตกอยู่',
  })
  term!: ReportTermModel | null;

  @ApiProperty({
    type: ReportSeriesModel,
    nullable: true,
    description: 'ชุดการประเมินที่งานนี้อยู่ (null = งานเดี่ยว ไม่อยู่ในชุด)',
  })
  series!: ReportSeriesModel | null;

  @ApiProperty({ type: ReportCourseModel })
  course!: ReportCourseModel;

  @ApiProperty({ type: [ReportTargetModel] })
  targets!: ReportTargetModel[];

  @ApiProperty({ type: [ReportMatchModel] })
  matches!: ReportMatchModel[];

  @ApiProperty({ type: [ReportResultModel] })
  results!: ReportResultModel[];
}

export class ScoreReportModel {
  @ApiProperty({
    type: String,
    format: 'date-time',
    description: 'เวลาที่สร้างรายงาน (เวลาไทยแบบเดียวกับ DB)',
  })
  generated_at!: Date;

  @ApiProperty({ type: [ReportAssignmentModel] })
  assignments!: ReportAssignmentModel[];
}

export class SeriesRoundCriterionModel {
  @ApiProperty() label!: string;
  @ApiProperty({ type: Number, nullable: true }) score!: number | null;
  @ApiProperty({ type: Number, nullable: true }) max_score!: number | null;
}

export class SeriesRoundCriteriaModel {
  @ApiProperty({ format: 'uuid' }) assignment_id!: string;
  @ApiProperty({
    type: [SeriesRoundCriterionModel],
    description: 'คะแนนรายหัวข้อของครั้ง เรียงตามลำดับในเกณฑ์',
  })
  criteria!: SeriesRoundCriterionModel[];
}

/** ผู้ถูกประเมินหนึ่งรายในชุด: งานทุกครั้ง + คะแนนรายหัวข้อของแต่ละครั้ง */
export class SeriesTargetReportModel extends ScoreReportModel {
  @ApiProperty({ type: [SeriesRoundCriteriaModel] })
  round_criteria!: SeriesRoundCriteriaModel[];
}

export class ViewScoreRowKeyModel {
  @ApiProperty() assignment_id!: string;
  @ApiProperty({ description: 'assignment_targets.id' }) target_id!: string;
}

export class ViewScoreFilterOptionsModel {
  @ApiProperty() faculties!: { id: string; name: string }[];
  @ApiProperty() courses!: { id: string; course_code: string; name: string }[];
  @ApiProperty({ type: [String] }) evaluation_types!: string[];
}

/** หน้าหนึ่งของตาราง score/view-scores — รายงานเฉพาะผู้ถูกประเมินในหน้านี้ + ลำดับแถว */
export class ViewScoreResultsModel extends ScoreReportModel {
  @ApiProperty({ type: [ViewScoreRowKeyModel] }) rows!: ViewScoreRowKeyModel[];
  @ApiProperty() total_count!: number;
  @ApiProperty({ type: ViewScoreFilterOptionsModel })
  filter_options!: ViewScoreFilterOptionsModel;
}
