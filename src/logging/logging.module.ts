import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import type { Logger } from 'pino';
import { createFileLogger, LogSettings } from './log-files';

export const APPLICATION_LOGGER = Symbol('APPLICATION_LOGGER');
export const REQUEST_LOGGER = Symbol('REQUEST_LOGGER');

@Global()
@Module({
  providers: [
    {
      provide: APPLICATION_LOGGER,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        createFileLogger('application', config.get<LogSettings>('log')!),
    },
    {
      provide: REQUEST_LOGGER,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        createFileLogger('request', {
          ...config.get<LogSettings>('log')!,
          // LOG_LEVEL คุมเฉพาะ application log — request ต้องเก็บครบทุกรายการ
          level: 'info',
        }),
    },
  ],
  exports: [APPLICATION_LOGGER, REQUEST_LOGGER],
})
class LogFilesModule {}

/**
 * Application log = ทุกอย่างที่เขียนผ่าน Logger ของ Nest (การทำงาน คำเตือน error)
 * Request log = request ที่เข้ามา เขียนโดย requestLogMiddleware (ดู main.ts)
 */
@Module({
  imports: [
    LogFilesModule,
    LoggerModule.forRootAsync({
      imports: [LogFilesModule],
      inject: [APPLICATION_LOGGER],
      useFactory: (logger: Logger) => ({
        pinoHttp: {
          logger,
          autoLogging: false,
          // ผูกแค่ reqId กับ application log ไม่แนบ header ทั้งก้อน
          quietReqLogger: true,
        },
      }),
    }),
  ],
})
export class LoggingModule {}
