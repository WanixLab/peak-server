import { Module } from '@nestjs/common';
import { ExportReportController } from './export-report.controller';
import { ExportReportService } from './export-report.service';

@Module({
  controllers: [ExportReportController],
  providers: [ExportReportService],
  exports: [ExportReportService],
})
export class ExportReportModule {}
