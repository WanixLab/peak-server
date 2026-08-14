import { Injectable } from '@nestjs/common';
import { ServiceResponse } from '../../../response';

@Injectable()
export class FormBuilderService {
  // TODO: implement form-builder business logic
  ping(): ServiceResponse<string> {
    return ServiceResponse.ok('form-builder service is alive');
  }
}
