import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { RESPONSE_MESSAGE_KEY } from './response-message.decorator';
import { ServiceResponse } from './serviceResponse';

/**
 * ห่อค่าที่ handler คืนออกมาให้อยู่ในรูป `ServiceResponse` โดยอัตโนมัติ
 *
 * - ถ้า handler คืน `ServiceResponse` มาอยู่แล้ว จะไม่ห่อซ้ำ
 * - ตั้งข้อความ default ได้ด้วย `@ResponseMessage('...')` ที่ handler
 */
@Injectable()
export class ResponseInterceptor<T>
  implements NestInterceptor<T, ServiceResponse<T>>
{
  constructor(private readonly reflector: Reflector) {}

  intercept(
    context: ExecutionContext,
    next: CallHandler<T>,
  ): Observable<ServiceResponse<T>> {
    const message =
      this.reflector.getAllAndOverride<string>(RESPONSE_MESSAGE_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? 'Success';

    return next.handle().pipe(
      map((data) => {
        if (data instanceof ServiceResponse) {
          return data as ServiceResponse<T>;
        }
        return ServiceResponse.ok<T>(data as T, message);
      }),
    );
  }
}
