import { PartialType } from '@nestjs/swagger';
import { CreateGroupPermissionDto } from './create-group-permission.dto';

// ทุก field เป็น optional (PATCH/PUT — ส่งมาเฉพาะ field ที่อยากแก้)
export class UpdateGroupPermissionDto extends PartialType(
  CreateGroupPermissionDto,
) {}
