import { Module } from '@nestjs/common';
// ชื่อหมวดกับชื่อ module ย่อยตรงกัน ('5. Evaluation' ↔ tag 'evaluation')
// จึง alias ตัวย่อยไว้กันชนกับ class ของ module กลางในไฟล์นี้
import { EvaluationModule as EvaluationCoreModule } from './evaluation/evaluation.module';
import { EvaluatorAssignmentModule } from './evaluator-assignment/evaluator-assignment.module';

// module กลาง — รวมทุก module ย่อยของหมวด Evaluation
// (evaluation, evaluator-assignment)
@Module({
  imports: [EvaluationCoreModule, EvaluatorAssignmentModule],
  exports: [EvaluationCoreModule, EvaluatorAssignmentModule],
})
export class EvaluationGroupModule {}
