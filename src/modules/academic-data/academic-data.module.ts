import { Module } from '@nestjs/common';
import { AcademicTermModule } from './academic-term/academic-term.module';
import { CourseModule } from './course/course.module';
import { DepartmentModule } from './department/department.module';
import { FacultyModule } from './faculty/faculty.module';
import { GroupModule } from './group/group.module';
import { StudentModule } from './student/student.module';

// module กลาง — รวมทุก module ย่อยของ Academic Data
// (faculties, departments, academic-terms, courses, students, groups)
@Module({
  imports: [
    FacultyModule,
    DepartmentModule,
    AcademicTermModule,
    CourseModule,
    StudentModule,
    GroupModule,
  ],
  exports: [
    FacultyModule,
    DepartmentModule,
    AcademicTermModule,
    CourseModule,
    StudentModule,
    GroupModule,
  ],
})
export class AcademicDataModule {}
