import { Injectable } from '@nestjs/common';
import { ServiceResponse } from '../../../response';

@Injectable()
export class EvaluatorAssignmentService {
  // TODO: implement evaluator-assignment business logic
  ping(): ServiceResponse<string> {
    return ServiceResponse.ok('evaluator-assignment service is alive');
  }
}
