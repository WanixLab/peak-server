import { Injectable } from '@nestjs/common';

@Injectable()
export class NotificationService {
  // TODO: implement notification business logic
  ping(): string {
    return 'notification service is alive';
  }
}
