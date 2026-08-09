import { PartialType } from '@nestjs/swagger';
import { CreateFacultyDto } from './create-faculty.dto';

// ทุก field เป็น optional (ส่งมาเฉพาะ field ที่อยากแก้)
export class UpdateFacultyDto extends PartialType(CreateFacultyDto) {}
