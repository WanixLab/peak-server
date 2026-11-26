import { Module } from '@nestjs/common';
import {
  ConsentTopicController,
  MyConsentController,
} from './consent.controller';
import { ConsentService } from './consent.service';

@Module({
  controllers: [ConsentTopicController, MyConsentController],
  providers: [ConsentService],
  exports: [ConsentService],
})
export class ConsentModule {}
