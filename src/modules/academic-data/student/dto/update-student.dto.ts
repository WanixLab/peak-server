import { PartialType } from '@nestjs/swagger';
import { CreateStudentDto } from './create-student.dto';

// ทุก field เป็น optional (ส่งมาเฉพาะ field ที่อยากแก้)
export class UpdateStudentDto extends PartialType(CreateStudentDto) {}
