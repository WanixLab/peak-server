import { Injectable } from '@nestjs/common';

@Injectable()
export class EvaluationService {
  // TODO: implement evaluation business logic
  ping(): string {
    return 'evaluation service is alive';
  }
}
