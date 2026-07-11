import { Injectable } from '@nestjs/common';

@Injectable()
export class ScoringRubricService {
  // TODO: implement scoring-rubric business logic
  ping(): string {
    return 'scoring-rubric service is alive';
  }
}
