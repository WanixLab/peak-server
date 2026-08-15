import { Module } from '@nestjs/common';
import { MenuModule } from './menu/menu.module';

// module กลาง — รวมทุก module ย่อยของหมวด Other (menus)
@Module({
  imports: [MenuModule],
  exports: [MenuModule],
})
export class OtherModule {}
