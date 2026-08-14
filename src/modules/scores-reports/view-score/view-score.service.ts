import { Injectable } from '@nestjs/common';
import { ServiceResponse } from '../../../response';

@Injectable()
export class ViewScoreService {
  // TODO: implement view-score business logic
  ping(): ServiceResponse<string> {
    return ServiceResponse.ok('view-score service is alive');
  }
}
