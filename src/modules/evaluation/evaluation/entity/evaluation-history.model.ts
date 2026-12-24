import { ApiProperty } from '@nestjs/swagger';
import { PagedResult } from '../../../../common/dto/pagination.dto';
import {
  MyEvaluationsModel,
  MyEvaluationEvaluatorModel,
  MyEvaluationTargetModel,
} from './my-evaluation.model';

/**
 * โมเดลของหน้า "ประวัติการประเมิน" — 1 แถว = งานประเมิน 1 งานที่ส่งแล้ว
 */

export class EvaluationHistoryScoreModel {
  @ApiProperty({ description: 'คะแนนที่ได้ (รวมเฉพาะช่องที่ให้คะแนน)' })
  raw!: number;

  @ApiProperty({ description: 'คะแนนเต็มของช่องที่ตอบ' })
  max!: number;

  @ApiProperty({ description: 'ร้อยละ (0–100)' })
  percent!: number;
}

export class EvaluationHistoryItemModel {
  @ApiProperty({ format: 'uuid', description: 'evaluation_tasks.id' })
  id!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  submitted_at!: Date;

  @ApiProperty()
  attempt_no!: number;

  @ApiProperty({ format: 'uuid' })
  assignment_id!: string;

  @ApiProperty()
  assignment_title!: string;

  @ApiProperty({ example: 'committee' })
  evaluation_type!: string;

  @ApiProperty({ description: 'รหัสวิชา ชื่อวิชา' })
  course!: string;

  @ApiProperty()
  form_name!: string;

  @ApiProperty()
  form_version_no!: number;

  @ApiProperty({ type: MyEvaluationEvaluatorModel })
  evaluator!: MyEvaluationEvaluatorModel;

  @ApiProperty({
    description: 'ผู้ใช้ที่ login เป็นผู้ประเมินของงานนี้หรือไม่',
  })
  is_mine!: boolean;

  @ApiProperty({ type: MyEvaluationTargetModel })
  target!: MyEvaluationTargetModel;

  @ApiProperty({ description: 'จำนวนข้อที่ตอบ' })
  answered_count!: number;

  @ApiProperty({
    type: EvaluationHistoryScoreModel,
    nullable: true,
    description: 'null = แบบฟอร์มไม่มีช่องที่ให้คะแนน',
  })
  score!: EvaluationHistoryScoreModel | null;
}

export class EvaluationHistorySummaryModel {
  @ApiProperty({ description: 'การประเมินที่ส่งแล้วทั้งหมด (ตามตัวกรอง)' })
  total!: number;

  @ApiProperty({ description: 'จำนวนการมอบหมายที่เกี่ยวข้อง' })
  assignments!: number;

  @ApiProperty({ description: 'จำนวนผู้รับการประเมิน' })
  targets!: number;

  @ApiProperty({ description: 'จำนวนผู้ประเมิน' })
  evaluators!: number;
}

export class EvaluationHistoryModel {
  @ApiProperty({ type: [EvaluationHistoryItemModel] })
  items!: EvaluationHistoryItemModel[];

  @ApiProperty()
  total_count!: number;

  @ApiProperty({ type: EvaluationHistorySummaryModel })
  summary!: EvaluationHistorySummaryModel;

  @ApiProperty({
    description:
      'ผู้ใช้ดูงานของทุกคนได้ (ADMIN / SYSTEM_MANAGER) — ใช้ตัดสินว่าจะแสดงสวิตช์ "ดูของทุกคน"',
  })
  can_see_all!: boolean;
}

export class EvaluationHistoryAttemptModel {
  @ApiProperty()
  attempt_no!: number;

  @ApiProperty({ type: String, format: 'date-time' })
  submitted_at!: Date;

  @ApiProperty({ type: EvaluationHistoryScoreModel, nullable: true })
  score!: EvaluationHistoryScoreModel | null;
}

export class EvaluationHistoryFieldScoreModel {
  @ApiProperty({ format: 'uuid' })
  field_id!: string;

  @ApiProperty()
  raw!: number;

  @ApiProperty()
  max!: number;
}

export class PagedHistoryPeersModel extends PagedResult(
  EvaluationHistoryItemModel,
) {}

/** หน้า evaluation/history/view/:id — คำตอบของครั้งที่เลือก + บริบทสำหรับดูผล */
export class EvaluationHistoryDetailModel {
  @ApiProperty({
    type: EvaluationHistoryItemModel,
    description: 'ข้อมูลของครั้งที่เลือก',
  })
  item!: EvaluationHistoryItemModel;

  @ApiProperty({
    type: MyEvaluationsModel,
    description:
      'งาน + schema ฟอร์ม (โครงเดียวกับ my-tasks/:id) โดย response คือคำตอบของครั้งที่เลือก',
  })
  evaluation!: MyEvaluationsModel;

  @ApiProperty({
    type: [EvaluationHistoryAttemptModel],
    description: 'ทุกครั้งที่ส่ง เรียงจากครั้งแรก',
  })
  attempts!: EvaluationHistoryAttemptModel[];

  @ApiProperty({
    type: [EvaluationHistoryFieldScoreModel],
    description: 'คะแนนรายข้อของครั้งที่เลือก',
  })
  field_scores!: EvaluationHistoryFieldScoreModel[];

  @ApiProperty({
    type: [EvaluationHistoryItemModel],
    description:
      'ผลของผู้ประเมินทุกคนที่ประเมินเป้าหมายเดียวกันในการมอบหมายนี้ (ครั้งล่าสุดของแต่ละคน รวมรายการนี้)',
  })
  peers!: EvaluationHistoryItemModel[];
}
