import { Module } from '@nestjs/common';
import { ConsentModule } from './consent/consent.module';
import { MenuModule } from './menu/menu.module';
import { StatusModule } from './status/status.module';

// module กลาง — รวมทุก module ย่อยของหมวด Other (menus, statuses, consents)
@Module({
  imports: [MenuModule, StatusModule, ConsentModule],
  exports: [MenuModule, StatusModule, ConsentModule],
})
export class OtherModule {}
