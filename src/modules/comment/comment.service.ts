import { Injectable } from '@nestjs/common';

@Injectable()
export class CommentService {
  // TODO: implement comment business logic
  ping(): string {
    return 'comment service is alive';
  }
}
