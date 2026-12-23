import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { safeUrl, setRequestError } from '../../logging/request-log.middleware';
import { ServiceResponse } from '../dto/service-response.dto';

/**
 * แปลง exception ทุกชนิดให้ตอบกลับในรูป `ServiceResponse` เดียวกับ success
 *
 * - `HttpException` (เช่น NotFoundException, BadRequestException): ใช้ status
 *   และข้อความจาก exception นั้น ๆ; ถ้า ValidationPipe แนบ error หลายรายการมา
 *   จะถูกเก็บไว้ใน `data`
 * - error อื่น ๆ ที่ไม่คาดคิด: ตอบ 500 และไม่เปิดเผยรายละเอียดภายใน
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Internal server error';
    let data: unknown = null;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();

      if (typeof body === 'string') {
        message = body;
      } else if (body && typeof body === 'object') {
        const payload = body as Record<string, unknown>;
        const rawMessage = payload.message;

        if (Array.isArray(rawMessage)) {
          // ข้อความจาก ValidationPipe มักเป็น array — เก็บรายละเอียดไว้ใน data
          message = 'Validation failed';
          data = { errors: rawMessage };
        } else if (typeof rawMessage === 'string') {
          message = rawMessage;
        } else {
          message = exception.message;
        }
      }
    } else if (exception instanceof Error) {
      message = 'Internal server error';
    }

    if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      // log เฉพาะ error ฝั่ง server เพื่อไม่ให้ log ท่วมด้วย 4xx ปกติ
      this.logger.error(
        `${request.method} ${safeUrl(request.originalUrl)} -> ${status}` +
          (exception instanceof Error ? '' : `: ${String(exception)}`),
        exception instanceof Error ? exception.stack : undefined,
      );
    }

    // ให้ request log บอกสาเหตุได้ (validation error มีหลายรายการอยู่ใน data)
    const errors = (data as { errors?: unknown[] } | null)?.errors;
    setRequestError(response, errors ? errors.join(', ') : message);

    response.status(status).json(ServiceResponse.fail(message, data));
  }
}
