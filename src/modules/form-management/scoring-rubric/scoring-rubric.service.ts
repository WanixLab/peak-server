import { Injectable } from '@nestjs/common';
import { ServiceResponse } from '../../../response';

@Injectable()
export class ScoringRubricService {
  // TODO: implement scoring-rubric business logic
  ping(): ServiceResponse<string> {
    return ServiceResponse.ok('scoring-rubric service is alive');
  }
}
