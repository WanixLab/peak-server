import { Test, TestingModule } from '@nestjs/testing';
import { ExportReportService } from './export-report.service';

describe('ExportReportService', () => {
  let service: ExportReportService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [ExportReportService],
    }).compile();

    service = module.get<ExportReportService>(ExportReportService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
