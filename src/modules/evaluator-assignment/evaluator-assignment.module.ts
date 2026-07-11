import { Module } from '@nestjs/common';
import { EvaluatorAssignmentController } from './evaluator-assignment.controller';
import { EvaluatorAssignmentService } from './evaluator-assignment.service';

@Module({
  controllers: [EvaluatorAssignmentController],
  providers: [EvaluatorAssignmentService],
  exports: [EvaluatorAssignmentService],
})
export class EvaluatorAssignmentModule {}
