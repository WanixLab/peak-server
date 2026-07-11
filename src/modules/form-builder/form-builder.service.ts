import { Injectable } from '@nestjs/common';

@Injectable()
export class FormBuilderService {
  // TODO: implement form-builder business logic
  ping(): string {
    return 'form-builder service is alive';
  }
}
