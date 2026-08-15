import { Module } from '@nestjs/common';
import { AuditLogModule } from './audit-log/audit-log.module';

// module กลาง — รวมทุก module ย่อยของหมวด System
@Module({
  imports: [AuditLogModule],
  exports: [AuditLogModule],
})
export class SystemModule {}
