import { Injectable } from '@nestjs/common';
import { ServiceResponse } from '../../response';

@Injectable()
export class SubjectService {
  // TODO: implement subject business logic
  ping(): ServiceResponse<string> {
    return ServiceResponse.ok('subject service is alive');
  }
}
