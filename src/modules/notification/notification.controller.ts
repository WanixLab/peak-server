import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { nowLocal } from '../../common/time.util';
import { PrismaService } from '../../database/prisma.service';
import { ServiceResponse } from '../../response';
import { CurrentUser } from '../authentication/auth/decorators/current-user.decorator';
import type { AuthUser } from '../authentication/auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../authentication/auth/guards/jwt-auth.guard';
import { MENU_ACTION, MENU_PATH } from '../../constants';
import { RequireMenuPermission } from '../authentication/auth/decorators/require-menu-permission.decorator';
import { MenuPermissionGuard } from '../authentication/auth/guards/menu-permission.guard';
import { ListNotificationsDto } from './dto/list-notifications.dto';
import { SendTestEmailDto } from './dto/send-test-email.dto';
import { NotificationService } from './notification.service';

const notificationSelect = {
  id: true,
  type: true,
  title: true,
  message: true,
  link: true,
  read_at: true,
  created_at: true,
} as const;

/** การแจ้งเตือนของผู้ใช้ที่ล็อกอินอยู่ — ทุกคนเข้าถึงได้ ไม่ต้องมีสิทธิ์เมนู */
@ApiTags('notification')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('notifications')
export class NotificationController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notification: NotificationService,
  ) {}

  /** รายชื่อ template อีเมลที่ส่งทดสอบได้ — ต้องมีสิทธิ์จัดการผู้ใช้ */
  @ApiOperation({
    summary: 'รายชื่อ template อีเมลที่ส่งทดสอบได้',
    description: 'ต้องมีสิทธิ์ MANAGE เมนู Users',
  })
  @Get('test-email/templates')
  @UseGuards(MenuPermissionGuard)
  @RequireMenuPermission(MENU_PATH.USER, MENU_ACTION.MANAGE)
  testEmailTemplates() {
    return ServiceResponse.ok(
      { templates: this.notification.mailTemplates },
      'Mail templates retrieved successfully',
    );
  }

  /**
   * ส่งอีเมลทดสอบ (ข้อมูลตัวอย่าง) — template ว่าง = ส่งทุกแบบ
   * ต้องมีสิทธิ์จัดการผู้ใช้
   */
  @ApiOperation({
    summary: 'ส่งอีเมลทดสอบ',
    description:
      'ส่งอีเมลด้วยข้อมูลตัวอย่างไปยัง `to` ระบุ `template` เพื่อส่งเฉพาะแบบ หรือเว้นว่างเพื่อส่งทุกแบบ คืนผลแยกรายฉบับ (SENT / SKIPPED / FAILED) ต้องมีสิทธิ์ MANAGE เมนู Users',
  })
  @Post('test-email')
  @UseGuards(MenuPermissionGuard)
  @RequireMenuPermission(MENU_PATH.USER, MENU_ACTION.MANAGE)
  async sendTestEmail(@Body() dto: SendTestEmailDto) {
    if (
      dto.template &&
      !this.notification.mailTemplates.includes(dto.template)
    ) {
      throw new BadRequestException(`Unknown mail template: ${dto.template}`);
    }
    const results = await this.notification.sendTestMail(dto.to, dto.template);
    return ServiceResponse.ok({ results }, 'Test email processed');
  }

  @ApiOperation({ summary: 'รายการแจ้งเตือนของฉัน' })
  @Get()
  async findAll(
    @Query() query: ListNotificationsDto,
    @CurrentUser() actor: AuthUser,
  ) {
    const where = {
      user_id: actor.userId,
      ...(query.unread_only ? { read_at: null } : {}),
    };
    const [items, total_count, unread_count] = await Promise.all([
      this.prisma.notifications.findMany({
        where,
        select: notificationSelect,
        orderBy: { created_at: 'desc' },
        skip: query.page * query.page_size,
        take: query.page_size,
      }),
      this.prisma.notifications.count({ where }),
      this.prisma.notifications.count({
        where: { user_id: actor.userId, read_at: null },
      }),
    ]);
    return ServiceResponse.ok(
      { items, total_count, unread_count },
      'Notifications retrieved successfully',
    );
  }

  @ApiOperation({ summary: 'จำนวนแจ้งเตือนที่ยังไม่อ่าน' })
  @Get('unread-count')
  async unreadCount(@CurrentUser() actor: AuthUser) {
    const count = await this.prisma.notifications.count({
      where: { user_id: actor.userId, read_at: null },
    });
    return ServiceResponse.ok({ count }, 'Unread count retrieved successfully');
  }

  @ApiOperation({ summary: 'อ่านแจ้งเตือนทั้งหมด' })
  @Patch('read-all')
  async readAll(@CurrentUser() actor: AuthUser) {
    await this.prisma.notifications.updateMany({
      where: { user_id: actor.userId, read_at: null },
      data: { read_at: nowLocal() },
    });
    return ServiceResponse.empty('All notifications marked as read');
  }

  @ApiOperation({ summary: 'อ่านแจ้งเตือน' })
  @Patch(':id/read')
  async read(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.prisma.notifications.updateMany({
      where: { id, user_id: actor.userId, read_at: null },
      data: { read_at: nowLocal() },
    });
    return ServiceResponse.empty('Notification marked as read');
  }
}
