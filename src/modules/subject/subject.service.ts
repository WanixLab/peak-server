import { Injectable } from '@nestjs/common';

@Injectable()
export class SubjectService {
  // TODO: implement subject business logic
  ping(): string {
    return 'subject service is alive';
  }
}
