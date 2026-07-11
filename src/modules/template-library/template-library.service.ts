import { Injectable } from '@nestjs/common';

@Injectable()
export class TemplateLibraryService {
  // TODO: implement template-library business logic
  ping(): string {
    return 'template-library service is alive';
  }
}
