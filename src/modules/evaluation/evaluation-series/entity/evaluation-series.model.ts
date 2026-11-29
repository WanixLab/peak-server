import { ApiProperty } from '@nestjs/swagger';
import { PagedResult } from '../../../../common/dto/pagination.dto';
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

  @ApiProperty({ description: 'จำนวนงานประเมิน (วงรอบ) ที่ผูกอยู่' })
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

export class PagedEvaluationSeriesModel extends PagedResult(
  EvaluationSeriesModel,
) {}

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

  @ApiProperty({ type: SeriesRefModel, description: 'แบบฟอร์มของรอบนี้' })
  form!: SeriesRefModel & { version_no: number };
}

export class EvaluationSeriesDetailModel extends EvaluationSeriesModel {
  @ApiProperty({ type: [SeriesRoundModel] })
  rounds!: SeriesRoundModel[];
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

  @ApiProperty({ nullable: true, description: 'null = ยังไม่มีผลของรอบนี้' })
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

  @ApiProperty({ description: 'จำนวนวงรอบทั้งหมดของชุด' })
  total_rounds!: number;

  @ApiProperty({ description: 'จำนวนวงรอบที่มีผลคะแนนแล้ว' })
  graded_rounds!: number;

  @ApiProperty({ nullable: true, description: 'ผลรวมคะแนนดิบของรอบที่มีผล' })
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
