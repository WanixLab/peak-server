import { Injectable } from '@nestjs/common';
import { ServiceResponse } from '../../../response';

@Injectable()
export class DashboardService {
  // TODO: implement dashboard business logic
  ping(): ServiceResponse<string> {
    return ServiceResponse.ok('dashboard service is alive');
  }
}
