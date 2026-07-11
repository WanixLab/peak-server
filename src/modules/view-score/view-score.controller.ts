import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ViewScoreService } from './view-score.service';

@ApiTags('view-score')
@Controller('view-score')
export class ViewScoreController {
  constructor(private readonly viewScoreService: ViewScoreService) {}

  @Get('health')
  health(): string {
    return this.viewScoreService.ping();
  }
}
