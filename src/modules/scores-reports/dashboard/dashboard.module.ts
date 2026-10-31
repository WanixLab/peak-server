import { Module } from '@nestjs/common';
import { ViewScoreModule } from '../view-score/view-score.module';
import { DashboardController } from './dashboard.controller';

// แดชบอร์ดใช้ข้อมูลรายงานคะแนนชุดเดียวกับ view-score
@Module({
  imports: [ViewScoreModule],
  controllers: [DashboardController],
})
export class DashboardModule {}
