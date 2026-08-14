import { Module } from '@nestjs/common';
import { AuditLogModule } from './audit-log/audit-log.module';

// module กลาง — รวมทุก module ย่อยของหมวด Support (audit-log)
@Module({
  imports: [AuditLogModule],
  exports: [AuditLogModule],
})
export class SupportModule {}
