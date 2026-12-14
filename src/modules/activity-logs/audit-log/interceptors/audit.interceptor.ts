import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  Observable,
  catchError,
  defer,
  from,
  mergeMap,
  throwError,
} from 'rxjs';
import {
  AUDIT_ACTOR_TYPE,
  AUDIT_EVENT,
  AUDIT_RESULT,
} from '../../../../constants';
import type { AuthUser } from '../../../authentication/auth/decorators/current-user.decorator';
import { AuditLogService } from '../audit-log.service';
import type { AuditSnapshot } from '../audit-snapshot.service';
import { AUDIT_METADATA, AuditMetadata } from '../decorators/audit.decorator';
import type { AuditLogChange } from '../interfaces/record-audit-log.interface';
import { auditRequest, entityIdOf } from '../utils/audit-context.util';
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

/** จำนวนผู้รับแจ้งเตือนที่ endpoint ตอบกลับ ({ data: { notified } }) */
function notifiedOf(result: unknown): AuditLogChange[] {
  const data = (result as { data?: { notified?: unknown } } | null)?.data;
  return typeof data?.notified === 'number'
    ? [{ field: 'notified', newValue: String(data.notified) }]
    : [];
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
    // เปลี่ยนรหัสผ่านไม่มี id ใน path — ข้อมูลที่ถูกแก้คือบัญชีของผู้ทำรายการเอง
    const changesOwnPassword =
      event.eventCode === AUDIT_EVENT.PASSWORD_CHANGED.eventCode;
    const paramId =
      req.params?.[entityParam] ??
      (changesOwnPassword ? req.user?.userId : undefined);

    const actor = () => {
      if (req.user) {
        return {
          id: req.user.userId,
          name: req.user.username,
          type: AUDIT_ACTOR_TYPE.USER,
        };
      }
      // ยังไม่ได้ล็อกอิน (เช่น login ไม่ผ่าน) — ใช้ชื่อผู้ใช้ที่กรอกมา
      const typed =
        req.body?.identifier ?? req.body?.username ?? req.body?.email;
      return {
        name: typeof typed === 'string' ? typed : undefined,
        type: AUDIT_ACTOR_TYPE.USER,
      };
    };

    const run = (before: AuditSnapshot | null) =>
      next.handle().pipe(
        mergeMap((result: unknown) => {
          if (mode !== 'full') return [result];
          return from(
            this.auditLog
              .record(
                {
                  ...event,
                  entityId: paramId ?? entityIdOf(result),
                  actor: actor(),
                  result: AUDIT_RESULT.SUCCESS,
                  extraChanges: changesOwnPassword
                    ? [{ field: 'password', newValue: '[CHANGED]' }]
                    : notifiedOf(result),
                },
                before,
              )
              .then(() => result),
          );
        }),
        catchError((error: unknown) => {
          if (isAudited(error)) return throwError(() => error);
          markAudited(error);
          return from(
            this.auditLog.record(
              {
                ...event,
                entityId: paramId,
                actor: actor(),
                result: auditResultOf(error),
                description: auditErrorMessage(error),
              },
              before,
            ),
          ).pipe(mergeMap(() => throwError(() => error)));
        }),
      );

    // mode 'errors': service ถ่ายสภาพก่อนแก้เองใน track()
    const pipeline =
      mode === 'full' && paramId
        ? defer(() =>
            this.auditLog.snapshot({ ...event, entityId: paramId }),
          ).pipe(mergeMap(run))
        : run(null);

    return new Observable((subscriber) =>
      auditRequest.run({ body: req.body }, () =>
        pipeline.subscribe(subscriber),
      ),
    );
  }
}
