import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { nowLocal } from '../../common/time.util';
import { PrismaService } from '../../database/prisma.service';
import { ServiceResponse } from '../../response';
import { CurrentUser } from '../authentication/auth/decorators/current-user.decorator';
import type { AuthUser } from '../authentication/auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../authentication/auth/guards/jwt-auth.guard';
import { ListNotificationsDto } from './dto/list-notifications.dto';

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
  constructor(private readonly prisma: PrismaService) {}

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

  @Get('unread-count')
  async unreadCount(@CurrentUser() actor: AuthUser) {
    const count = await this.prisma.notifications.count({
      where: { user_id: actor.userId, read_at: null },
    });
    return ServiceResponse.ok({ count }, 'Unread count retrieved successfully');
  }

  @Patch('read-all')
  async readAll(@CurrentUser() actor: AuthUser) {
    await this.prisma.notifications.updateMany({
      where: { user_id: actor.userId, read_at: null },
      data: { read_at: nowLocal() },
    });
    return ServiceResponse.empty('All notifications marked as read');
  }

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
