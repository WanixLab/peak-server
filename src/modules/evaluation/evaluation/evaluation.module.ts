import { Module } from '@nestjs/common';
import { EvaluationController } from './evaluation.controller';
import { EvaluationService } from './evaluation.service';
import { EvaluationScoringService } from './scoring/evaluation-scoring.service';

@Module({
  controllers: [EvaluationController],
  providers: [EvaluationService, EvaluationScoringService],
  exports: [EvaluationService, EvaluationScoringService],
})
export class EvaluationModule {}
