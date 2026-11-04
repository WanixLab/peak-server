import { Module } from '@nestjs/common';
import { EvaluationSeriesModule } from '../../evaluation/evaluation-series/evaluation-series.module';
import { ViewScoreController } from './view-score.controller';
import { ViewScoreService } from './view-score.service';

@Module({
  // ชุดวงรอบ (series) ของหน้า score/view-scores ใช้ service เดียวกับ /evaluation-series
  imports: [EvaluationSeriesModule],
  controllers: [ViewScoreController],
  providers: [ViewScoreService],
  exports: [ViewScoreService],
})
export class ViewScoreModule {}
