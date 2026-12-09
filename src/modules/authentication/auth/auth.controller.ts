import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Ip,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { AuthService } from './auth.service';
import { CurrentUser } from './decorators/current-user.decorator';
import type { AuthUser } from './decorators/current-user.decorator';
import { ChangePasswordDto } from './dto/change-password.dto';
import { ConfirmPasswordDto } from './dto/confirm-password.dto';
import { LockAccountDto } from './dto/lock-account.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshDto } from './dto/refresh.dto';
import { RegisterDto } from './dto/register.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { Audit } from '../../activity-logs/audit-log/decorators/audit.decorator';
import { AUDIT_EVENT } from '../../../constants';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  @Audit(AUDIT_EVENT.LOGIN_FAILED, { mode: 'errors' })
  @HttpCode(HttpStatus.OK)
  login(
    @Body() dto: LoginDto,
    @Ip() ip: string,
    @Headers('user-agent') userAgent?: string,
  ) {
    return this.authService.login(dto, { ip, userAgent });
  }

  // Dev-only: รายชื่อ user ทั้งหมด + เข้าสู่ระบบเป็น user ใดก็ได้ (404 ใน uat และ production)
  @Get('dev/users')
  devUsers() {
    return this.authService.devListUsers();
  }

  @Post('dev/login/:userId')
  @HttpCode(HttpStatus.OK)
  devLogin(
    @Param('userId') userId: string,
    @Ip() ip: string,
    @Headers('user-agent') userAgent?: string,
  ) {
    return this.authService.devLogin(userId, { ip, userAgent });
  }

  // ข้อมูล session ปัจจุบันของโทเคนที่แนบมา (frontend เรียกหลัง login / ตอนเปิดแอป)
  @Get('me')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  me(@CurrentUser() user: AuthUser) {
    return this.authService.getSession(user.userId, user.sessionId);
  }

  @Patch('me')
  @Audit(AUDIT_EVENT.USER_UPDATED, { mode: 'errors' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  updateProfile(
    @CurrentUser('userId') userId: string,
    @Body() dto: UpdateProfileDto,
  ) {
    return this.authService.updateProfile(userId, dto);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  refresh(
    @Body() dto: RefreshDto,
    @Ip() ip: string,
    @Headers('user-agent') userAgent?: string,
  ) {
    return this.authService.refresh(dto.refreshToken, { ip, userAgent });
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  logout(@CurrentUser() user: AuthUser) {
    return this.authService.logout(user.userId, user.username);
  }

  // สร้าง user — เช็ค username/email ซ้ำ (เฉพาะ user ที่ is_active = true)
  //
  // โหมด admin (มี session): เปิด 2 บรรทัด @ApiBearerAuth() + @UseGuards ไว้
  //   → actor ใน audit = admin ที่ล็อกอิน
  // โหมด public/test (ไม่ต้อง token): คอมเมนต์ 2 บรรทัดนั้นออก
  //   → actor = undefined → service ใช้ user ที่สร้างเป็น actor แทน
  @Post('register')
  @Audit(AUDIT_EVENT.USER_CREATED, { mode: 'errors' })
  @ApiBearerAuth() // ← คอมเมนต์เพื่อทดสอบแบบ public
  @UseGuards(JwtAuthGuard) // ← คอมเมนต์เพื่อทดสอบแบบ public
  register(@Body() dto: RegisterDto, @CurrentUser() actor?: AuthUser) {
    return this.authService.register(dto, actor);
  }

  // เปลี่ยนรหัสผ่านของผู้ใช้ที่ล็อกอินอยู่ (ต้องยืนยันรหัสผ่านปัจจุบัน)
  @Post('change-password')
  @Audit(AUDIT_EVENT.PASSWORD_CHANGED)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  changePassword(
    @CurrentUser('userId') userId: string,
    @Body() dto: ChangePasswordDto,
  ) {
    return this.authService.changePassword(userId, dto);
  }

  // ขอลิงก์ตั้งรหัสผ่านใหม่ทางอีเมล — ตอบ 204 เสมอ
  @Post('forgot-password')
  @Throttle({ default: { limit: 5, ttl: 15 * 60 * 1000 } })
  @HttpCode(HttpStatus.NO_CONTENT)
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.requestPasswordReset(dto);
  }

  // ตั้งรหัสผ่านใหม่ด้วย token จากอีเมล
  @Post('reset-password')
  @Audit(AUDIT_EVENT.PASSWORD_RESET, { mode: 'errors' })
  @Throttle({ default: { limit: 10, ttl: 15 * 60 * 1000 } })
  @HttpCode(HttpStatus.NO_CONTENT)
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto);
  }

  // ยืนยันรหัสผ่านก่อนทำ action สำคัญ (คืน { valid: true } / 401 ถ้าผิด)
  @Post('confirm-password')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  confirmPassword(
    @CurrentUser('userId') userId: string,
    @Body() dto: ConfirmPasswordDto,
  ) {
    return this.authService.verifyPassword(userId, dto.password);
  }

  // ล็อกบัญชีตาม id — ระบุเวลาได้ (until / minutes)
  @Patch(':id/lock')
  @Audit(AUDIT_EVENT.ACCOUNT_LOCKED)
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  lockAccount(@Param('id') id: string, @Body() dto: LockAccountDto) {
    return this.authService.lockAccount(id, dto);
  }

  // ปลดล็อกบัญชีตาม id (เคลียร์ locked_until + ตัวนับใส่รหัสผิด)
  @Patch(':id/unlock')
  @Audit(AUDIT_EVENT.ACCOUNT_UNLOCKED)
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  unlockAccount(@Param('id') id: string) {
    return this.authService.unlockAccount(id);
  }
}
