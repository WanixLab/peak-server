import { Injectable } from '@nestjs/common';
import { ServiceResponse } from '../../response';

@Injectable()
export class NotificationService {
  // TODO: implement notification business logic
  ping(): ServiceResponse<string> {
    return ServiceResponse.ok('notification service is alive');
  }
}
