import { Injectable } from '@nestjs/common';

@Injectable()
export class OrganizationService {
  // TODO: implement organization business logic
  ping(): string {
    return 'organization service is alive';
  }
}
