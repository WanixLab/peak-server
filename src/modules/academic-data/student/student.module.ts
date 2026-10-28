import { Module } from '@nestjs/common';
import { StudentImportService } from './student-import.service';
import { StudentController } from './student.controller';
import { StudentService } from './student.service';

@Module({
  controllers: [StudentController],
  providers: [StudentService, StudentImportService],
  exports: [StudentService],
})
export class StudentModule {}
