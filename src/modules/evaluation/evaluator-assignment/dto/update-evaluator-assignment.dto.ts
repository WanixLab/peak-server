import { CreateEvaluatorAssignmentDto } from './create-evaluator-assignment.dto';

// ส่งข้อมูลทั้งฟอร์ม (wizard ส่งครบทุกช่องเสมอ) — คู่ที่ยังอยู่จะเก็บงานประเมินเดิมไว้
// ยกเว้น series_id / round_no / weight: ไม่ส่ง = คงค่าเดิม, null = ล้างค่า
export class UpdateEvaluatorAssignmentDto extends CreateEvaluatorAssignmentDto {}
