import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { Logger } from 'pino';
import type { AuthUser } from '../modules/authentication/auth/decorators/current-user.decorator';

const SECRET_PARAM = /token|password|secret|otp|api_?key/i;

/** URL สำหรับลง log — ปิดค่าของ query ที่เป็นความลับ */
export function safeUrl(url: string): string {
  const [path, query] = url.split(/\?(.*)/s, 2);
  if (!query) return path.slice(0, 2000);
  const params = new URLSearchParams(query);
  for (const key of new Set(params.keys())) {
    if (SECRET_PARAM.test(key)) params.set(key, '***');
  }
  return `${path}?${params.toString()}`.slice(0, 2000);
}

/** ข้อความ error ที่ตอบกลับ — HttpExceptionFilter ใส่ให้ เพื่อให้ request log บอกสาเหตุได้ */
export function setRequestError(res: Response, message: string): void {
  res.locals.requestError = message;
}

/**
 * บันทึกทุก request (ยกเว้น OPTIONS ของ CORS) เมื่อจบการตอบกลับ
 *
 * - ต้องวางเป็น middleware ตัวแรก จึงจะเห็น request ที่ตกตั้งแต่ body parser / 404 / 429 ด้วย
 * - สร้าง request id ให้ request ใช้ร่วมกับ application log (reqId) และส่งกลับทาง X-Request-Id
 * - ไม่เก็บ body และ header ที่เป็นความลับ
 */
export function requestLogMiddleware(logger: Logger) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const reqId = randomUUID();
    req.id = reqId;
    res.setHeader('X-Request-Id', reqId);
    if (req.method === 'OPTIONS') return next();

    const startedAt = performance.now();
    res.once('close', () => {
      // ผู้เรียกปิดการเชื่อมต่อก่อนได้คำตอบ
      const aborted = !res.writableFinished;
      const status = aborted && !res.headersSent ? null : res.statusCode;
      const user = req.user as AuthUser | undefined;
      const url = safeUrl(req.originalUrl);
      const error = res.locals.requestError as string | undefined;
      const level =
        status !== null && status >= 500
          ? 'error'
          : status === null || status >= 400
            ? 'warn'
            : 'info';

      logger[level](
        {
          reqId,
          method: req.method,
          url,
          status,
          durationMs: Math.round(performance.now() - startedAt),
          ip: req.ip,
          userId: user?.userId,
          username: user?.username,
          userAgent: req.headers['user-agent']?.slice(0, 500),
          aborted: aborted || undefined,
          // ข้อความ 404 มี URL เต็มอยู่ด้วย
          error: error?.replaceAll(req.originalUrl, url),
        },
        `${req.method} ${url} ${status ?? 'aborted'}`,
      );
    });
    next();
  };
}
