import { Module } from '@nestjs/common';
import { EvaluatorAssignmentController } from './evaluator-assignment.controller';
import { EvaluatorAssignmentService } from './evaluator-assignment.service';
import { EvaluationModule } from '../evaluation/evaluation.module';

@Module({
  imports: [EvaluationModule],
  controllers: [EvaluatorAssignmentController],
  providers: [EvaluatorAssignmentService],
  exports: [EvaluatorAssignmentService],
})
export class EvaluatorAssignmentModule {}
