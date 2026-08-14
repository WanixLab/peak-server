import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';

// module กลาง — รวมทุก module ย่อยของหมวด Authentication (auth)
@Module({
  imports: [AuthModule],
  exports: [AuthModule],
})
export class AuthenticationModule {}
