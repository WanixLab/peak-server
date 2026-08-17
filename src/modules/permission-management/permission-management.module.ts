import { Module } from '@nestjs/common';
import { GroupPermissionModule } from './group-permission/group-permission.module';
import { UserModule } from './user/user.module';

// module กลาง — รวมทุก module ย่อยของหมวด Permission Management (user, group-permission)
@Module({
  imports: [UserModule, GroupPermissionModule],
  exports: [UserModule, GroupPermissionModule],
})
export class PermissionManagementModule {}
