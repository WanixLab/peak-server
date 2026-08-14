import { Module } from '@nestjs/common';
import { DashboardModule } from './dashboard/dashboard.module';
import { ViewScoreModule } from './view-score/view-score.module';

// module กลาง — รวมทุก module ย่อยของหมวด Scores & Reports (view-score, dashboard)
@Module({
  imports: [ViewScoreModule, DashboardModule],
  exports: [ViewScoreModule, DashboardModule],
})
export class ScoresReportsModule {}
