import { Injectable } from '@nestjs/common';

@Injectable()
export class AuditLogService {
  // TODO: implement audit-log business logic
  ping(): string {
    return 'audit-log service is alive';
  }
}
