import { Module } from '@nestjs/common';
import { FormBuilderModule } from '../../form-management/form-builder/form-builder.module';
import { EvaluationController } from './evaluation.controller';
import { EvaluationService } from './evaluation.service';
import { EvaluationScoringService } from './scoring/evaluation-scoring.service';

@Module({
  // ใช้ FormBuilderService.getVersion ดึง schema ของแบบฟอร์มให้ผู้ประเมิน
  imports: [FormBuilderModule],
  controllers: [EvaluationController],
  providers: [EvaluationService, EvaluationScoringService],
  exports: [EvaluationService, EvaluationScoringService],
})
export class EvaluationModule {}
