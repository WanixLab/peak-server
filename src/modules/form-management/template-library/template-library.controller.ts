import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { TemplateLibraryService } from './template-library.service';

@ApiTags('template-library')
@Controller('template-library')
export class TemplateLibraryController {
  constructor(
    private readonly templateLibraryService: TemplateLibraryService,
  ) {}

  @Get('health')
  health() {
    return this.templateLibraryService.ping();
  }
}
