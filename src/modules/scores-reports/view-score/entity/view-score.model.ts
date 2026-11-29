import { ApiProperty } from '@nestjs/swagger';
import {
  MyScoreAssignmentModel,
  MyScoreCourseModel,
  MyScoreEvaluatorModel,
  MyScoreResultModel,
  MyScoreTargetModel,
  MyScoreValueModel,
} from '../../dashboard/entity/my-score.model';

/**
 * โมเดลของหน้า "ผลการประเมิน" (score/view-scores)
 * — หนึ่งแถวคือผู้ถูกประเมินหนึ่งคน/กลุ่มในหนึ่งงาน ใช้โครงเดียวกับหน้า my-scores
 */

export class ViewScoreFacultyModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;
}

export class ViewScoreCourseModel extends MyScoreCourseModel {
  @ApiProperty({ type: ViewScoreFacultyModel })
  faculty!: ViewScoreFacultyModel;
}

export class ViewScoreAssignmentModel extends MyScoreAssignmentModel {
  @ApiProperty({ type: ViewScoreCourseModel })
  declare course: ViewScoreCourseModel;
}

export class ViewScoreTargetModel extends MyScoreTargetModel {
  @ApiProperty()
  name!: string;

  @ApiProperty({ description: 'รหัสนิสิต (กลุ่มเป็นค่าว่าง)' })
  code!: string;
}

export class ViewScoreItemModel {
  @ApiProperty({ type: ViewScoreAssignmentModel })
  assignment!: ViewScoreAssignmentModel;

  @ApiProperty({ type: ViewScoreTargetModel })
  target!: ViewScoreTargetModel;

  @ApiProperty({
    type: MyScoreResultModel,
    nullable: true,
    description: 'null = ยังไม่มีผู้ประเมินส่งคะแนน',
  })
  result!: MyScoreResultModel | null;

  @ApiProperty({ type: [MyScoreEvaluatorModel] })
  evaluators!: MyScoreEvaluatorModel[];
}

export class ViewScoresModel {
  @ApiProperty({ type: [ViewScoreItemModel] })
  items!: ViewScoreItemModel[];
}

export class ViewScoreFieldOptionModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  label!: string;
}

export class ViewScoreFieldModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  label!: string;

  @ApiProperty({ example: 'radio' })
  field_type!: string;

  @ApiProperty({ type: [ViewScoreFieldOptionModel] })
  options!: ViewScoreFieldOptionModel[];
}

export class ViewScoreAnswerModel {
  @ApiProperty({ format: 'uuid' })
  field_id!: string;

  @ApiProperty({ type: String, nullable: true })
  value_text!: string | null;

  @ApiProperty({ type: Number, nullable: true })
  value_number!: number | null;

  @ApiProperty({ type: Boolean, nullable: true })
  value_boolean!: boolean | null;

  @ApiProperty({ type: [String], format: 'uuid' })
  option_ids!: string[];
}

export class ViewScoreResponseModel {
  @ApiProperty({ format: 'uuid', description: 'evaluation_responses.id' })
  id!: string;

  @ApiProperty({ format: 'uuid', description: 'assignment_matches.id' })
  match_id!: string;

  @ApiProperty()
  attempt_no!: number;

  @ApiProperty({ type: String, format: 'date-time' })
  submitted_at!: Date;

  @ApiProperty({ type: [ViewScoreAnswerModel] })
  answers!: ViewScoreAnswerModel[];
}

export class ViewScoreDetailModel {
  @ApiProperty({ format: 'uuid', description: 'assignment_targets.id' })
  target_id!: string;

  @ApiProperty({ type: [ViewScoreFieldModel] })
  fields!: ViewScoreFieldModel[];

  @ApiProperty({
    type: [ViewScoreResponseModel],
    description: 'คำตอบล่าสุดที่ส่งแล้วของผู้ประเมินแต่ละคน',
  })
  responses!: ViewScoreResponseModel[];
}

/** หนึ่งแถวของไฟล์ส่งออก (sheet รายผู้ประเมิน) = ผู้ประเมิน 1 คน × ผู้ถูกประเมิน 1 รายการ */
export class ScoreExportRowModel {
  @ApiProperty({ format: 'uuid', description: 'assignment_matches.id' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  assignment_id!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty({ example: 'committee' })
  evaluation_type!: string;

  @ApiProperty()
  course_code!: string;

  @ApiProperty()
  course_name!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'ปีการศึกษา / ภาคเรียน ที่วันเริ่มงานตกอยู่ (null = ไม่อยู่ในภาคเรียนใด)',
  })
  term!: string | null;

  @ApiProperty({ format: 'uuid', description: 'assignment_targets.id' })
  target_id!: string;

  @ApiProperty()
  target_name!: string;

  @ApiProperty({ enum: ['student', 'group', 'user'] })
  target_type!: string;

  @ApiProperty({
    description:
      'ชื่อผู้ประเมิน ("ผู้ประเมินคนที่ n" เมื่องานไม่เปิดเผยผู้ประเมิน)',
  })
  evaluator_name!: string;

  @ApiProperty({ enum: ['submitted', 'pending'] })
  status!: string;

  @ApiProperty({ type: MyScoreValueModel, nullable: true })
  score!: MyScoreValueModel | null;

  @ApiProperty({
    type: Boolean,
    nullable: true,
    description: 'ผลผ่าน/ไม่ผ่านของผู้ถูกประเมิน (จาก evaluation_results)',
  })
  is_passed!: boolean | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  submitted_at!: Date | null;

  @ApiProperty({
    description: 'คำตอบรายข้อ "คำถาม: คำตอบ" คั่นด้วยขึ้นบรรทัดใหม่',
  })
  answers!: string;
}

export class ScoreExportModel {
  @ApiProperty({ type: [ScoreExportRowModel] })
  items!: ScoreExportRowModel[];
}

export class ScoreBandCourseModel {
  @ApiProperty()
  course_code!: string;

  @ApiProperty()
  course_name!: string;

  @ApiProperty({ description: 'จำนวนผลลัพธ์ของวิชานี้ในช่วงคะแนน' })
  count!: number;
}

export class ScoreBandModel {
  @ApiProperty({ example: '70–79' })
  label!: string;

  @ApiProperty({ description: 'คะแนน (%) ต่ำสุดของช่วง' })
  min!: number;

  @ApiProperty({ description: 'คะแนน (%) สูงสุดของช่วง' })
  max!: number;

  @ApiProperty()
  count!: number;

  @ApiProperty({ description: 'สัดส่วนจากผลที่มีคะแนนทั้งหมด (0–1)' })
  share!: number;

  @ApiProperty({
    type: [ScoreBandCourseModel],
    description: 'รายวิชาในช่วงนี้ เรียงจากจำนวนมากไปน้อย',
  })
  courses!: ScoreBandCourseModel[];
}

export class CourseAverageModel {
  @ApiProperty({ format: 'uuid' })
  course_id!: string;

  @ApiProperty()
  course_code!: string;

  @ApiProperty()
  course_name!: string;

  @ApiProperty({ description: 'คะแนนเฉลี่ย (%) ทศนิยม 1 ตำแหน่ง' })
  average!: number;

  @ApiProperty({ description: 'จำนวนผลที่มีคะแนน' })
  results!: number;
}

export class ViewScoreSummaryModel {
  @ApiProperty({ description: 'ผลลัพธ์ทั้งหมด (หลังกรอง)' })
  total!: number;

  @ApiProperty({ description: 'จำนวนผลที่มีคะแนน' })
  scored!: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'คะแนนเฉลี่ย (%) ของผลที่มีคะแนน',
  })
  average!: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'อัตราผ่าน (%) จากผลที่ตัดสินแล้ว — null เมื่อยังไม่มีผลที่ตัดสิน',
  })
  pass_rate!: number | null;

  @ApiProperty({ description: 'จำนวนผลที่ยังรอผล' })
  pending!: number;

  @ApiProperty({ description: 'ผู้ประเมินส่งแล้ว (%) จากผู้ประเมินทั้งหมด' })
  completion!: number;

  @ApiProperty({ type: [ScoreBandModel] })
  distribution!: ScoreBandModel[];

  @ApiProperty({
    type: ScoreBandModel,
    nullable: true,
    description: 'ช่วงคะแนนที่มีผลมากที่สุด',
  })
  top_band!: ScoreBandModel | null;

  @ApiProperty({
    type: [CourseAverageModel],
    description: 'เรียงจากคะแนนเฉลี่ยสูงไปต่ำ',
  })
  course_averages!: CourseAverageModel[];
}
