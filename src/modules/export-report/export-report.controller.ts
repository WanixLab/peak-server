import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ExportReportService } from './export-report.service';

@ApiTags('export-report')
@Controller('export-report')
export class ExportReportController {
  constructor(private readonly exportReportService: ExportReportService) {}

  @Get('health')
  health(): string {
    return this.exportReportService.ping();
  }
}
