import { Injectable } from '@nestjs/common';
import { nowLocal } from '../../../common/time.util';
import { PrismaService } from '../../../database/prisma.service';
import { ServiceResponse } from '../../../response';
import { CreateSupportRequestDto } from './dto/create-support-request.dto';
import {
  SupportChannelModel,
  SupportRequestReceiptModel,
} from './entity/support.model';
import { formatRequestNo } from './support-request-no.util';

@Injectable()
export class SupportService {
  constructor(private readonly prisma: PrismaService) {}

  async findChannels(): Promise<ServiceResponse<SupportChannelModel[]>> {
    const channels = await this.prisma.support_channels.findMany({
      where: { is_active: true, is_published: true },
      select: {
        id: true,
        code: true,
        type: true,
        title: true,
        value: true,
        description: true,
        availability: true,
      },
      orderBy: [{ sort_order: 'asc' }, { created_at: 'asc' }],
    });
    return ServiceResponse.ok(
      channels,
      'Support channels retrieved successfully',
    );
  }

  /** ผู้ส่งไม่ได้ล็อกอิน จึงไม่บอกว่าอีเมลหรือชื่อผู้ใช้ที่กรอกมีในระบบหรือไม่ */
  async createRequest(
    dto: CreateSupportRequestDto,
    meta: { ip?: string; userAgent?: string },
  ): Promise<ServiceResponse<SupportRequestReceiptModel>> {
    const created = await this.prisma.support_requests.create({
      data: {
        issue_type: dto.issue_type,
        name: dto.name,
        email: dto.email,
        username: dto.username || null,
        details: dto.details,
        ip_address: meta.ip?.slice(0, 100) ?? null,
        user_agent: meta.userAgent?.slice(0, 1000) ?? null,
        created_at: nowLocal(),
      },
      select: { request_no: true },
    });
    return ServiceResponse.created(
      { request_no: formatRequestNo(created.request_no) },
      'Support request created successfully',
    );
  }
}
