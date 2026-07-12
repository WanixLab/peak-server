import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';

import configuration from './config/configuration';
import { validationSchema } from './config/validation.schema';
import { PrismaModule } from './database/prisma.module';
import { RedisModule } from './redis/redis.module';
import { HttpExceptionFilter } from './response/http-exception.filter';
import { ResponseInterceptor } from './response/response.interceptor';

// Feature modules (16)
import { AuthModule } from './modules/auth/auth.module';
import { OrganizationModule } from './modules/organization/organization.module';
import { SubjectModule } from './modules/subject/subject.module';
import { MemberModule } from './modules/member/member.module';
import { GroupPermissionModule } from './modules/group-permission/group-permission.module';
import { FormBuilderModule } from './modules/form-builder/form-builder.module';
import { TemplateLibraryModule } from './modules/template-library/template-library.module';
import { ScoringRubricModule } from './modules/scoring-rubric/scoring-rubric.module';
import { EvaluatorAssignmentModule } from './modules/evaluator-assignment/evaluator-assignment.module';
import { EvaluationModule } from './modules/evaluation/evaluation.module';
import { CommentModule } from './modules/comment/comment.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { ViewScoreModule } from './modules/view-score/view-score.module';
import { ExportReportModule } from './modules/export-report/export-report.module';
import { AuditLogModule } from './modules/audit-log/audit-log.module';
import { NotificationModule } from './modules/notification/notification.module';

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
          process.env.NODE_ENV !== 'production'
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

    // 16 feature modules
    AuthModule,
    OrganizationModule,
    SubjectModule,
    MemberModule,
    GroupPermissionModule,
    FormBuilderModule,
    TemplateLibraryModule,
    ScoringRubricModule,
    EvaluatorAssignmentModule,
    EvaluationModule,
    CommentModule,
    DashboardModule,
    ViewScoreModule,
    ExportReportModule,
    AuditLogModule,
    NotificationModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    // ห่อทุก response ที่สำเร็จให้เป็น ServiceResponse โดยอัตโนมัติ
    { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
    // แปลง error ทุกชนิดให้อยู่ในรูป ServiceResponse เดียวกัน
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
  ],
})
export class AppModule {}
