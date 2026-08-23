import { Module } from '@nestjs/common';
import { FormBuilderModule } from '../form-builder/form-builder.module';
import { ScoringRubricController } from './scoring-rubric.controller';
import { ScoringRubricService } from './scoring-rubric.service';

@Module({
  imports: [FormBuilderModule],
  controllers: [ScoringRubricController],
  providers: [ScoringRubricService],
  exports: [ScoringRubricService],
})
export class ScoringRubricModule {}
