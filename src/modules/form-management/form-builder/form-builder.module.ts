import { Module } from '@nestjs/common';
import { FormBuilderController } from './form-builder.controller';
import { FormAccessService } from './form-access.service';
import { FormBuilderService } from './form-builder.service';

@Module({
  controllers: [FormBuilderController],
  providers: [FormAccessService, FormBuilderService],
  exports: [FormAccessService, FormBuilderService],
})
export class FormBuilderModule {}
