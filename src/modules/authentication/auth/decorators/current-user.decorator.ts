import { createParamDecorator, ExecutionContext } from '@nestjs/common';

// สิ่งที่ JwtStrategy.validate() คืนออกมา = req.user
export interface AuthUser {
  userId: string;
  email: string;
  username: string;
  /** session id (sid ในโทเคน) — ใช้ดึงข้อมูล session ปัจจุบัน */
  sessionId: string;
}

/**
 * ดึงข้อมูล user ที่ล็อกอินอยู่จาก request (ต้องมี JwtAuthGuard ก่อน)
 *
 * @example
 * findMe(@CurrentUser() user: AuthUser) {}
 * update(@CurrentUser('username') username: string) {}
 */
export const CurrentUser = createParamDecorator(
  (data: keyof AuthUser | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest<{ user?: AuthUser }>();
    const user = request.user;
    return data ? user?.[data] : user;
  },
);
