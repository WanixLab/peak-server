import { Module } from '@nestjs/common';
import { ViewScoreController } from './view-score.controller';
import { ViewScoreService } from './view-score.service';

@Module({
  controllers: [ViewScoreController],
  providers: [ViewScoreService],
  exports: [ViewScoreService],
})
export class ViewScoreModule {}
