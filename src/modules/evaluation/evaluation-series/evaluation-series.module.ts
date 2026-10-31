import { Module } from '@nestjs/common';
import { EvaluatorAssignmentModule } from '../evaluator-assignment/evaluator-assignment.module';
import { EvaluationSeriesController } from './evaluation-series.controller';
import { EvaluationSeriesService } from './evaluation-series.service';

@Module({
  imports: [EvaluatorAssignmentModule],
  controllers: [EvaluationSeriesController],
  providers: [EvaluationSeriesService],
  exports: [EvaluationSeriesService],
})
export class EvaluationSeriesModule {}
