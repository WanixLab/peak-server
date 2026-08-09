import { Injectable } from '@nestjs/common';
import { ServiceResponse } from '../../response';

@Injectable()
export class OrganizationService {
  // TODO: implement organization business logic
  ping(): ServiceResponse<string> {
    return ServiceResponse.ok('organization service is alive');
  }
}
