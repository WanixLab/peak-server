import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ScoringRubricService } from './scoring-rubric.service';

@ApiTags('scoring-rubric')
@Controller('scoring-rubric')
export class ScoringRubricController {
  constructor(private readonly scoringRubricService: ScoringRubricService) {}

  @Get('health')
  health() {
    return this.scoringRubricService.ping();
  }
}
