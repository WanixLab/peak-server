import { ApiProperty } from '@nestjs/swagger';
import { PagedResult } from '../../../../common/dto/pagination.dto';
import {
  ASSIGNMENT_STATES,
  type AssignmentState,
} from '../../evaluator-assignment/entity/evaluator-assignment.model';
import { SERIES_SCORE_METHODS } from '../dto/create-evaluation-series.dto';

export class SeriesRefModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ nullable: true })
  code!: string | null;

  @ApiProperty()
  name!: string;
}

export class EvaluationSeriesModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ nullable: true })
  description!: string | null;

  @ApiProperty({ nullable: true })
  total_rounds!: number | null;

  @ApiProperty({ enum: SERIES_SCORE_METHODS })
  score_method!: string;

  @ApiProperty({ type: SeriesRefModel })
  course!: SeriesRefModel;

  @ApiProperty({ type: SeriesRefModel, nullable: true })
  semester!: SeriesRefModel | null;

  @ApiProperty({ type: SeriesRefModel })
  status!: SeriesRefModel;

  @ApiProperty({ description: 'จำนวนงานประเมิน (ครั้ง) ที่ผูกอยู่' })
  round_count!: number;

  @ApiProperty({ nullable: true })
  latest_round_no!: number | null;

  @ApiProperty()
  created_by!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  created_at!: Date;

  @ApiProperty({ nullable: true })
  updated_by!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  updated_at!: Date | null;
}

export class SeriesRoundModel {
  @ApiProperty()
  round_no!: number;

  @ApiProperty({ format: 'uuid', description: 'evaluation_assignments.id' })
  assignment_id!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty({ nullable: true })
  weight!: number | null;

  @ApiProperty()
  evaluation_type!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  start_at!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  due_at!: Date;

  @ApiProperty({ type: SeriesRefModel, description: 'แบบฟอร์มของครั้งนี้' })
  form!: SeriesRefModel & { version_no: number };

  @ApiProperty({
    enum: ASSIGNMENT_STATES,
    description: 'คำนวณจาก start_at / due_at',
  })
  status!: AssignmentState;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  closed_at!: Date | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  results_released_at!: Date | null;

  @ApiProperty({ description: 'จำนวนงานประเมินของครั้งนี้' })
  task_count!: number;

  @ApiProperty({ description: 'จำนวนงานประเมินที่ส่งแล้ว' })
  submitted_count!: number;
}

export class EvaluationSeriesDetailModel extends EvaluationSeriesModel {
  @ApiProperty({ type: [SeriesRoundModel] })
  rounds!: SeriesRoundModel[];
}

/** ตัวเลขสรุปของทุกชุดในขอบเขต ไม่ขึ้นกับตัวกรอง */
export class EvaluationSeriesSummaryModel {
  @ApiProperty({ description: 'จำนวนชุดทั้งหมด' })
  total!: number;

  @ApiProperty({ description: 'ชุดที่ยังมอบหมายไม่ครบ (รวมชุดที่ไม่มีงาน)' })
  incomplete!: number;

  @ApiProperty({ description: 'ชุดที่ยังไม่มีงานประเมินเลย' })
  empty!: number;

  @ApiProperty({ description: 'จำนวนครั้งที่มอบหมายแล้ว' })
  rounds!: number;

  @ApiProperty({ description: 'จำนวนครั้งที่กำลังเปิดประเมิน' })
  active_rounds!: number;

  @ApiProperty()
  total_tasks!: number;

  @ApiProperty()
  submitted!: number;
}

export class PagedEvaluationSeriesModel extends PagedResult(
  EvaluationSeriesDetailModel,
) {
  @ApiProperty({ type: EvaluationSeriesSummaryModel })
  summary!: EvaluationSeriesSummaryModel;
}

export class SeriesRoundScoreModel {
  @ApiProperty()
  round_no!: number;

  @ApiProperty({ format: 'uuid' })
  assignment_id!: string;

  @ApiProperty()
  assignment_title!: string;

  @ApiProperty({ nullable: true })
  weight!: number | null;

  @ApiProperty({ nullable: true, description: 'null = ยังไม่มีผลของครั้งนี้' })
  score!: number | null;

  @ApiProperty({ nullable: true })
  max_score!: number | null;

  @ApiProperty({ nullable: true })
  score_percent!: number | null;

  @ApiProperty({ nullable: true })
  is_passed!: boolean | null;
}

export class SeriesTargetScoreModel {
  @ApiProperty({ enum: ['student', 'group', 'user'] })
  target_type!: string;

  @ApiProperty({ format: 'uuid', description: 'students.id หรือ groups.id' })
  target_id!: string;

  @ApiProperty({ nullable: true, description: 'รหัสนิสิต (กลุ่ม = null)' })
  target_code!: string | null;

  @ApiProperty({ nullable: true })
  target_name!: string | null;

  @ApiProperty({ enum: SERIES_SCORE_METHODS })
  score_method!: string;

  @ApiProperty({ description: 'จำนวนครั้งทั้งหมดของชุด' })
  total_rounds!: number;

  @ApiProperty({ description: 'จำนวนครั้งที่มีผลคะแนนแล้ว' })
  graded_rounds!: number;

  @ApiProperty({ nullable: true, description: 'ผลรวมคะแนนดิบของครั้งที่มีผล' })
  total_score!: number | null;

  @ApiProperty({ nullable: true })
  total_max_score!: number | null;

  @ApiProperty({
    nullable: true,
    description: 'คะแนนรวมเป็นเปอร์เซ็นต์ ตาม score_method',
  })
  total_percent!: number | null;

  @ApiProperty({ type: [SeriesRoundScoreModel] })
  rounds!: SeriesRoundScoreModel[];
}
