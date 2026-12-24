import { Module } from '@nestjs/common';
import { ConsentModule } from './consent/consent.module';
import { MenuModule } from './menu/menu.module';
import { StatusModule } from './status/status.module';
import { SupportModule } from './support/support.module';
import { TestDataModule } from './test-data/test-data.module';

@Module({
  imports: [
    MenuModule,
    StatusModule,
    ConsentModule,
    SupportModule,
    TestDataModule,
  ],
  exports: [MenuModule, StatusModule, ConsentModule],
})
export class OtherModule {}
