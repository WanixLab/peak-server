import { Module } from '@nestjs/common';
// ชื่อหมวดกับชื่อ module ย่อยตรงกัน ('5. Evaluation' ↔ tag 'evaluation')
// จึง alias ตัวย่อยไว้กันชนกับ class ของ module กลางในไฟล์นี้
import { EvaluationModule as EvaluationCoreModule } from './evaluation/evaluation.module';
import { EvaluationSeriesModule } from './evaluation-series/evaluation-series.module';
import { EvaluatorAssignmentModule } from './evaluator-assignment/evaluator-assignment.module';
import { AssignmentLifecycleModule } from './assignment-lifecycle/assignment-lifecycle.module';

// module กลาง — รวมทุก module ย่อยของหมวด Evaluation
// (evaluation, evaluator-assignment, evaluation-series)
@Module({
  imports: [
    EvaluationCoreModule,
    EvaluatorAssignmentModule,
    EvaluationSeriesModule,
    AssignmentLifecycleModule,
  ],
  exports: [
    EvaluationCoreModule,
    EvaluatorAssignmentModule,
    EvaluationSeriesModule,
  ],
})
export class EvaluationGroupModule {}
