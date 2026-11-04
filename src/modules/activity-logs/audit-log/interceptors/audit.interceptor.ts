import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable, catchError, from, mergeMap, throwError } from 'rxjs';
import { AUDIT_ACTOR_TYPE, AUDIT_RESULT } from '../../../../constants';
import type { AuthUser } from '../../../authentication/auth/decorators/current-user.decorator';
import { AuditLogService } from '../audit-log.service';
import { AUDIT_METADATA, AuditMetadata } from '../decorators/audit.decorator';
import {
  auditErrorMessage,
  auditResultOf,
  isAudited,
  markAudited,
} from '../utils/audit-result.util';

interface AuditRequest {
  user?: AuthUser;
  params?: Record<string, string>;
  body?: Record<string, unknown>;
}

/** ดึง id จากผลลัพธ์ (ServiceResponse.data.id หรือ object.id) */
function entityIdOf(result: unknown): string | undefined {
  if (!result || typeof result !== 'object') return undefined;
  const data = (result as { data?: unknown }).data ?? result;
  if (data && typeof data === 'object' && 'id' in data) {
    const id = data.id;
    if (typeof id === 'string' || typeof id === 'number') return String(id);
  }
  return undefined;
}

/** บันทึก audit ให้ endpoint ที่ติด @Audit(...) — ทั้ง สำเร็จ / เตือน / ล้มเหลว */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly auditLog: AuditLogService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const meta = this.reflector.get<AuditMetadata | undefined>(
      AUDIT_METADATA,
      context.getHandler(),
    );
    if (!meta) return next.handle();

    const req = context.switchToHttp().getRequest<AuditRequest>();
    const { event, mode = 'full', entityParam = 'id' } = meta;
    const paramId = req.params?.[entityParam];

    const actor = () => {
      if (req.user) {
        return {
          id: req.user.userId,
          name: req.user.username,
          type: AUDIT_ACTOR_TYPE.USER,
        };
      }
      // ยังไม่ได้ล็อกอิน (เช่น login ไม่ผ่าน) — ใช้ชื่อผู้ใช้ที่กรอกมา
      const typed = req.body?.username ?? req.body?.email;
      return {
        name: typeof typed === 'string' ? typed : undefined,
        type: AUDIT_ACTOR_TYPE.USER,
      };
    };

    return next.handle().pipe(
      mergeMap((result: unknown) => {
        if (mode !== 'full') return [result];
        return from(
          this.auditLog
            .record({
              ...event,
              entityId: paramId ?? entityIdOf(result),
              actor: actor(),
              result: AUDIT_RESULT.SUCCESS,
            })
            .then(() => result),
        );
      }),
      catchError((error: unknown) => {
        if (isAudited(error)) return throwError(() => error);
        markAudited(error);
        return from(
          this.auditLog.record({
            ...event,
            entityId: paramId,
            actor: actor(),
            result: auditResultOf(error),
            description: auditErrorMessage(error),
          }),
        ).pipe(mergeMap(() => throwError(() => error)));
      }),
    );
  }
}
