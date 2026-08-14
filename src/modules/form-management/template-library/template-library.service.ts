import { Injectable } from '@nestjs/common';
import { ServiceResponse } from '../../../response';

@Injectable()
export class TemplateLibraryService {
  // TODO: implement template-library business logic
  ping(): ServiceResponse<string> {
    return ServiceResponse.ok('template-library service is alive');
  }
}
