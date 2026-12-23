import { Module } from '@nestjs/common';
import { EvaluationSeriesModule } from '../../evaluation/evaluation-series/evaluation-series.module';
import { FormBuilderModule } from '../../form-management/form-builder/form-builder.module';
import { ViewScoreController } from './view-score.controller';
import { ViewScoreService } from './view-score.service';

@Module({
  // ชุดการประเมิน (series) ของหน้า score/view-scores ใช้ service เดียวกับ /evaluation-series
  // FormBuilderModule: schema ของฟอร์ม ใช้แสดงคำตอบหน้าตาเดียวกับ form preview
  imports: [EvaluationSeriesModule, FormBuilderModule],
  controllers: [ViewScoreController],
  providers: [ViewScoreService],
  exports: [ViewScoreService],
})
export class ViewScoreModule {}
