import { PartialType } from '@nestjs/swagger';
import { CreateDepartmentDto } from './create-department.dto';

// ทุก field เป็น optional (ส่งมาเฉพาะ field ที่อยากแก้)
export class UpdateDepartmentDto extends PartialType(CreateDepartmentDto) {}
