import { PartialType } from '@nestjs/swagger';
import { CreateCourseDto } from './create-course.dto';

// ทุก field เป็น optional (ส่งมาเฉพาะ field ที่อยากแก้)
export class UpdateCourseDto extends PartialType(CreateCourseDto) {}
