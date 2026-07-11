import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { FormBuilderService } from './form-builder.service';

@ApiTags('form-builder')
@Controller('form-builder')
export class FormBuilderController {
  constructor(private readonly formBuilderService: FormBuilderService) {}

  @Get('health')
  health(): string {
    return this.formBuilderService.ping();
  }
}
