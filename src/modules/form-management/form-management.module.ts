import { Module } from '@nestjs/common';
import { FormBuilderModule } from './form-builder/form-builder.module';
import { ScoringRubricModule } from './scoring-rubric/scoring-rubric.module';
import { TemplateLibraryModule } from './template-library/template-library.module';

// module กลาง — รวมทุก module ย่อยของหมวด Form Management
// (form-builder, scoring-rubric, template-library)
@Module({
  imports: [FormBuilderModule, ScoringRubricModule, TemplateLibraryModule],
  exports: [FormBuilderModule, ScoringRubricModule, TemplateLibraryModule],
})
export class FormManagementModule {}
