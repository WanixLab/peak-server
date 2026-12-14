import { Global, Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { AuditLogController } from './audit-log.controller';
import { AuditLogService } from './audit-log.service';
import { AuditSnapshotService } from './audit-snapshot.service';
import { AuditInterceptor } from './interceptors/audit.interceptor';

// @Global — module อื่นไม่ต้อง import AuditLogModule ก็ inject AuditLogService ได้เลย
@Global()
@Module({
  controllers: [AuditLogController],
  providers: [
    AuditLogService,
    AuditSnapshotService,
    // บันทึก audit อัตโนมัติให้ทุก endpoint ที่ติด @Audit(...)
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
  ],
  exports: [AuditLogService],
})
export class AuditLogModule {}
