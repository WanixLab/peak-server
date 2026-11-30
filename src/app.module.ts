import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { ScheduleModule } from '@nestjs/schedule';

import configuration from './config/configuration';
import { validationSchema } from './config/validation.schema';
import { PrismaModule } from './database/prisma.module';
import { RedisModule } from './redis/redis.module';
import { HttpExceptionFilter } from './response/filters/http-exception.filter';

// Feature modules — จัดกลุ่มตามหมวด API เดียวกับ TAG_GROUPS ใน main.ts
// (แต่ละ module กลางรวม module ย่อยของหมวดนั้นไว้ข้างใน)
import { AuthenticationModule } from './modules/authentication/authentication.module';
import { PermissionManagementModule } from './modules/permission-management/permission-management.module';
import { AcademicDataModule } from './modules/academic-data/academic-data.module';
import { FormManagementModule } from './modules/form-management/form-management.module';
import { EvaluationGroupModule } from './modules/evaluation/evaluation.module';
import { ScoresReportsModule } from './modules/scores-reports/scores-reports.module';
import { ActivityLogsModule } from './modules/activity-logs/activity-logs.module';
import { OtherModule } from './modules/other/other.module';
import { NotificationModule } from './modules/notification/notification.module';
import { AccessScopeModule } from './modules/authentication/access/access-scope.service';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      validationSchema,
      validationOptions: { abortEarly: false },
    }),
    LoggerModule.forRoot({
      pinoHttp: {
        transport:
          // pino-pretty เป็น devDependency ไม่มีใน image target production (prod, uat)
          !['production', 'uat'].includes(process.env.NODE_ENV ?? '')
            ? { target: 'pino-pretty', options: { singleLine: true } }
            : undefined,
        redact: ['req.headers.authorization', 'req.body.password'],
      },
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => [
        {
          ttl: config.get<number>('throttle.ttlSec')! * 1000,
          limit: config.get<number>('throttle.limit')!,
        },
      ],
    }),
    PrismaModule,
    RedisModule,
    ScheduleModule.forRoot(),
    NotificationModule,
    AccessScopeModule,

    // 8 หมวด API (ดู TAG_GROUPS ใน main.ts)
    AuthenticationModule,
    PermissionManagementModule,
    AcademicDataModule,
    FormManagementModule,
    EvaluationGroupModule,
    ScoresReportsModule,
    ActivityLogsModule,
    OtherModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    // แปลง error ทุกชนิดให้อยู่ในรูป ServiceResponse เดียวกัน
    // ฝั่ง success ต้องคืน ServiceResponse.xxx(...) เองใน service (ไม่ auto-wrap แล้ว)
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
  ],
})
export class AppModule {}
