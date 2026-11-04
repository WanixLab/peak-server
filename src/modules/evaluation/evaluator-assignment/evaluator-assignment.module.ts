import { Module } from '@nestjs/common';
import { EvaluatorAssignmentController } from './evaluator-assignment.controller';
import { EvaluatorAssignmentService } from './evaluator-assignment.service';
import { EvaluationScoringService } from '../evaluation/scoring/evaluation-scoring.service';

@Module({
  controllers: [EvaluatorAssignmentController],
  providers: [EvaluatorAssignmentService, EvaluationScoringService],
  exports: [EvaluatorAssignmentService],
})
export class EvaluatorAssignmentModule {}
