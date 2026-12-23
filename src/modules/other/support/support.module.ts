import { Module } from '@nestjs/common';
import {
  SupportChannelAdminController,
  SupportRequestAdminController,
} from './support-admin.controller';
import { SupportAdminService } from './support-admin.service';
import { SupportController } from './support.controller';
import { SupportService } from './support.service';

@Module({
  controllers: [
    SupportController,
    SupportRequestAdminController,
    SupportChannelAdminController,
  ],
  providers: [SupportService, SupportAdminService],
})
export class SupportModule {}
