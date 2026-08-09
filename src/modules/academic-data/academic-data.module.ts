import { Module } from '@nestjs/common';
import { DepartmentModule } from './department/department.module';
import { FacultyModule } from './faculty/faculty.module';

// module กลาง — รวมทุก module ย่อยของ Academic Data (faculties, departments, ...)
@Module({
  imports: [FacultyModule, DepartmentModule],
  exports: [FacultyModule, DepartmentModule],
})
export class AcademicDataModule {}
