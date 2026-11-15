import { Module } from '@nestjs/common';
import { ViewScoreModule } from '../view-score/view-score.module';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';
import { DashboardWidgetsService } from './dashboard-widgets.service';

// แดชบอร์ดใช้ข้อมูลรายงานคะแนนชุดเดียวกับ view-score
@Module({
  imports: [ViewScoreModule],
  controllers: [DashboardController],
  providers: [DashboardService, DashboardWidgetsService],
})
export class DashboardModule {}
