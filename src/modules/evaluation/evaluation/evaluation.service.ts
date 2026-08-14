import { Injectable } from '@nestjs/common';
import { ServiceResponse } from '../../../response';

@Injectable()
export class EvaluationService {
  // TODO: implement evaluation business logic
  ping(): ServiceResponse<string> {
    return ServiceResponse.ok('evaluation service is alive');
  }
}
