import { Module } from '@nestjs/common';
import { AuditLogModule } from './audit-log/audit-log.module';
import { SystemLogModule } from './system-log/system-log.module';

// module กลาง — รวมทุก module ย่อยของหมวด Activity Logs
@Module({
  imports: [AuditLogModule, SystemLogModule],
  exports: [AuditLogModule],
})
export class ActivityLogsModule {}
