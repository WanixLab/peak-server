import { Injectable } from '@nestjs/common';

@Injectable()
export class ViewScoreService {
  // TODO: implement view-score business logic
  ping(): string {
    return 'view-score service is alive';
  }
}
