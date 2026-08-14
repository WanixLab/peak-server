import { Module } from '@nestjs/common';
import { AcademicTermController } from './academic-term.controller';
import { AcademicTermService } from './academic-term.service';

@Module({
  controllers: [AcademicTermController],
  providers: [AcademicTermService],
  exports: [AcademicTermService],
})
export class AcademicTermModule {}
