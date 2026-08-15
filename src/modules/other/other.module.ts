import { Module } from '@nestjs/common';
import { MenuModule } from './menu/menu.module';
import { StatusModule } from './status/status.module';

// module กลาง — รวมทุก module ย่อยของหมวด Other (menus, statuses)
@Module({
  imports: [MenuModule, StatusModule],
  exports: [MenuModule, StatusModule],
})
export class OtherModule {}
