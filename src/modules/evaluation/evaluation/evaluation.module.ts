import { Module } from '@nestjs/common';
import { FormBuilderModule } from '../../form-management/form-builder/form-builder.module';
import { EvaluationController } from './evaluation.controller';
import { EvaluationService } from './evaluation.service';

@Module({
  // ใช้ FormBuilderService.getVersion ดึง schema ของแบบฟอร์มให้ผู้ประเมิน
  imports: [FormBuilderModule],
  controllers: [EvaluationController],
  providers: [EvaluationService],
  exports: [EvaluationService],
})
export class EvaluationModule {}
