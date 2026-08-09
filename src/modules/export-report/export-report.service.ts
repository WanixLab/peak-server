import { Injectable } from '@nestjs/common';
import { ServiceResponse } from '../../response';

@Injectable()
export class ExportReportService {
  // TODO: implement export-report business logic
  ping(): ServiceResponse<string> {
    return ServiceResponse.ok('export-report service is alive');
  }
}
