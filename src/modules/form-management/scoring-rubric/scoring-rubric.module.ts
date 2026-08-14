import { Module } from '@nestjs/common';
import { ScoringRubricController } from './scoring-rubric.controller';
import { ScoringRubricService } from './scoring-rubric.service';

@Module({
  controllers: [ScoringRubricController],
  providers: [ScoringRubricService],
  exports: [ScoringRubricService],
})
export class ScoringRubricModule {}
