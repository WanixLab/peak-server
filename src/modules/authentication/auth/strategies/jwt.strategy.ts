import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { nowLocal } from '../../../../common/time.util';
import { PrismaService } from '../../../../database/prisma.service';

export interface JwtPayload {
  sub: string;
  email: string;
  sid: string; // session id — ใช้เช็ค single-session
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.get<string>('jwt.secret')!,
    });
  }

  async validate(payload: JwtPayload) {
    const user = await this.prisma.user.findFirst({
      where: { id: payload.sub },
      select: { id: true, email: true, username: true, is_active: true },
    });
    if (!user || !user.is_active) {
      throw new UnauthorizedException('User is inactive or does not exist');
    }

    // Single session — โทเคนต้องผูกกับ session ที่ยัง active อยู่เท่านั้น
    // ถ้า login ที่อื่นแล้ว session นี้ถูก revoke → เด้งออก
    const session = await this.prisma.user_sessions.findFirst({
      where: { id: payload.sid, revoked_at: null },
      select: { expires_at: true },
    });
    if (!session || session.expires_at < nowLocal()) {
      throw new UnauthorizedException('Session revoked or signed in elsewhere');
    }

    return {
      userId: user.id,
      email: user.email,
      username: user.username,
      sessionId: payload.sid,
    };
  }
}
