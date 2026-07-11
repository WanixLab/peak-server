import { Injectable } from '@nestjs/common';

@Injectable()
export class DashboardService {
  // TODO: implement dashboard business logic
  ping(): string {
    return 'dashboard service is alive';
  }
}
