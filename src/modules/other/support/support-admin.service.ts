import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { isEmail, isURL } from 'class-validator';
import { nowLocal } from '../../../common/time.util';
import { AUDIT_ACTOR_TYPE, AUDIT_EVENT } from '../../../constants';
import { PrismaService } from '../../../database/prisma.service';
import { ServiceResponse } from '../../../response';
import { AuditLogService } from '../../activity-logs/audit-log/audit-log.service';
import { auditChanges } from '../../activity-logs/audit-log/utils/audit-diff.util';
import { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import {
  CreateSupportChannelDto,
  SupportChannelQueryDto,
  UpdateSupportChannelDto,
} from './dto/support-channel.dto';
import {
  SUPPORT_REQUEST_STATUSES,
  SupportRequestQueryDto,
  UpdateSupportRequestDto,
} from './dto/support-request.dto';
import {
  PagedSupportChannelModel,
  PagedSupportRequestModel,
  SupportChannelAdminModel,
  SupportRequestCountsModel,
  SupportRequestModel,
} from './entity/support.model';
import { formatRequestNo, parseRequestNo } from './support-request-no.util';

const channelSelect = {
  id: true,
  code: true,
  type: true,
  title: true,
  value: true,
  description: true,
  availability: true,
  sort_order: true,
  is_published: true,
  updated_by: true,
  updated_at: true,
} satisfies Prisma.support_channelsSelect;

// ไม่ส่ง ip_address / user_agent ออกไป เก็บไว้ตรวจสแปมในฐานข้อมูลเท่านั้น
const requestSelect = {
  id: true,
  request_no: true,
  issue_type: true,
  name: true,
  email: true,
  username: true,
  details: true,
  status: true,
  resolution_note: true,
  resolved_at: true,
  created_at: true,
  updated_by: true,
  updated_at: true,
} satisfies Prisma.support_requestsSelect;

type RequestRow = Prisma.support_requestsGetPayload<{
  select: typeof requestSelect;
}>;

const CHANNEL_SORT_FIELDS = ['sort_order', 'title', 'type'];
const REQUEST_SORT_FIELDS = ['request_no', 'name', 'status', 'created_at'];
const DONE_STATUSES = ['RESOLVED', 'CLOSED'];

/** ผู้ดูแลจัดการคำขอและช่องทางติดต่อ — เมนู /settings/support */
@Injectable()
export class SupportAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  // ==========================================================================
  // คำขอความช่วยเหลือ
  // ==========================================================================

  async findRequests(
    query: SupportRequestQueryDto,
  ): Promise<ServiceResponse<PagedSupportRequestModel>> {
    const where: Prisma.support_requestsWhereInput = {
      status: query.status,
      issue_type: query.issue_type,
    };
    const keyword = query.keyword?.trim();
    if (keyword) {
      const contains = { contains: keyword, mode: 'insensitive' as const };
      const requestNo = parseRequestNo(keyword);
      where.OR = [
        { name: contains },
        { email: contains },
        { username: contains },
        { details: contains },
        ...(requestNo === null ? [] : [{ request_no: requestNo }]),
      ];
    }
    const sorted =
      query.sort_field && REQUEST_SORT_FIELDS.includes(query.sort_field);
    const orderBy: Prisma.support_requestsOrderByWithRelationInput[] = [
      ...(sorted ? [{ [query.sort_field!]: query.sort_dir }] : []),
      { request_no: 'desc' },
    ];

    const [rows, total_count, grouped] = await Promise.all([
      this.prisma.support_requests.findMany({
        where,
        select: requestSelect,
        orderBy,
        skip: query.page * query.page_size,
        take: query.page_size,
      }),
      this.prisma.support_requests.count({ where }),
      this.prisma.support_requests.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
    ]);
    const counts = Object.fromEntries(
      SUPPORT_REQUEST_STATUSES.map((status) => [
        status,
        grouped.find((row) => row.status === status)?._count._all ?? 0,
      ]),
    ) as unknown as SupportRequestCountsModel;

    return ServiceResponse.ok(
      {
        items: rows.map((row) => this.toRequestModel(row)),
        total_count,
        counts,
      },
      'Support requests retrieved successfully',
    );
  }

  async updateRequest(
    id: string,
    dto: UpdateSupportRequestDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<SupportRequestModel>> {
    const before = await this.prisma.support_requests.findUnique({
      where: { id },
      select: requestSelect,
    });
    if (!before) throw new NotFoundException('ไม่พบคำขอความช่วยเหลือ');

    const status = dto.status ?? before.status;
    const patch = {
      status: dto.status,
      resolution_note:
        dto.resolution_note === undefined
          ? undefined
          : dto.resolution_note || null,
    };
    const updated = await this.auditLog.track(
      {
        ...AUDIT_EVENT.SUPPORT_REQUEST_UPDATED,
        entityId: id,
        actor: this.actorOf(actor),
        changes: auditChanges(before, patch),
      },
      () =>
        this.prisma.support_requests.update({
          where: { id },
          data: {
            ...patch,
            // เวลาที่ปิดเรื่องครั้งแรก เปิดเรื่องใหม่แล้วล้างค่า
            resolved_at: DONE_STATUSES.includes(status)
              ? (before.resolved_at ?? nowLocal())
              : null,
            updated_at: nowLocal(),
            updated_by: actor.username,
          },
          select: requestSelect,
        }),
    );
    return ServiceResponse.ok(
      this.toRequestModel(updated),
      'Support request updated successfully',
    );
  }

  // ==========================================================================
  // ช่องทางติดต่อ
  // ==========================================================================

  async findChannels(
    query: SupportChannelQueryDto,
  ): Promise<ServiceResponse<PagedSupportChannelModel>> {
    const where: Prisma.support_channelsWhereInput = { is_active: true };
    if (query.visibility === 'published') where.is_published = true;
    if (query.visibility === 'hidden') where.is_published = false;
    if (query.keyword) {
      where.OR = [
        { title: { contains: query.keyword, mode: 'insensitive' } },
        { value: { contains: query.keyword, mode: 'insensitive' } },
      ];
    }
    const field =
      query.sort_field && CHANNEL_SORT_FIELDS.includes(query.sort_field)
        ? query.sort_field
        : 'sort_order';
    const [items, total_count] = await Promise.all([
      this.prisma.support_channels.findMany({
        where,
        select: channelSelect,
        orderBy: [{ [field]: query.sort_dir }, { created_at: 'asc' }],
        skip: query.page * query.page_size,
        take: query.page_size,
      }),
      this.prisma.support_channels.count({ where }),
    ]);
    return ServiceResponse.ok(
      { items, total_count },
      'Support channels retrieved successfully',
    );
  }

  async findChannel(
    id: string,
  ): Promise<ServiceResponse<SupportChannelAdminModel>> {
    return ServiceResponse.ok(
      await this.getChannel(id),
      'Support channel retrieved successfully',
    );
  }

  async createChannel(
    dto: CreateSupportChannelDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<SupportChannelAdminModel>> {
    this.ensureValidValue(dto.type, dto.value);
    const code = await this.nextChannelCode(dto.type);
    const created = await this.auditLog.track(
      {
        ...AUDIT_EVENT.SUPPORT_CHANNEL_CREATED,
        actor: this.actorOf(actor),
      },
      () =>
        this.prisma.support_channels.create({
          data: {
            code,
            type: dto.type,
            title: dto.title,
            value: dto.value,
            description: dto.description || null,
            availability: dto.availability || null,
            sort_order: dto.sort_order ?? 1,
            is_published: dto.is_published ?? true,
            created_by: actor.username,
            created_at: nowLocal(),
          },
          select: channelSelect,
        }),
      (result) => result.id,
    );
    return ServiceResponse.created(
      created,
      'Support channel created successfully',
    );
  }

  async updateChannel(
    id: string,
    dto: UpdateSupportChannelDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<SupportChannelAdminModel>> {
    const before = await this.getChannel(id);
    this.ensureValidValue(dto.type ?? before.type, dto.value ?? before.value);
    const patch = {
      ...dto,
      ...(dto.description !== undefined && {
        description: dto.description || null,
      }),
      ...(dto.availability !== undefined && {
        availability: dto.availability || null,
      }),
    };
    const updated = await this.auditLog.track(
      {
        ...AUDIT_EVENT.SUPPORT_CHANNEL_UPDATED,
        entityId: id,
        actor: this.actorOf(actor),
        changes: auditChanges(before, patch),
      },
      () =>
        this.prisma.support_channels.update({
          where: { id },
          data: {
            ...patch,
            updated_at: nowLocal(),
            updated_by: actor.username,
          },
          select: channelSelect,
        }),
    );
    return ServiceResponse.ok(updated, 'Support channel updated successfully');
  }

  /** ลบแบบ soft delete */
  async removeChannel(
    id: string,
    actor: AuthUser,
  ): Promise<ServiceResponse<null>> {
    await this.getChannel(id);
    await this.auditLog.track(
      {
        ...AUDIT_EVENT.SUPPORT_CHANNEL_DELETED,
        entityId: id,
        actor: this.actorOf(actor),
      },
      () =>
        this.prisma.support_channels.update({
          where: { id },
          data: {
            is_active: false,
            updated_at: nowLocal(),
            updated_by: actor.username,
          },
          select: { id: true },
        }),
    );
    return ServiceResponse.empty('Support channel deleted successfully');
  }

  // ==========================================================================
  // helpers
  // ==========================================================================

  private toRequestModel(row: RequestRow): SupportRequestModel {
    return { ...row, request_no: formatRequestNo(row.request_no) };
  }

  private async getChannel(id: string): Promise<SupportChannelAdminModel> {
    const row = await this.prisma.support_channels.findFirst({
      where: { id, is_active: true },
      select: channelSelect,
    });
    if (!row) throw new NotFoundException('ไม่พบช่องทางติดต่อ');
    return row;
  }

  /** ค่านี้ถูกใช้สร้างลิงก์ในหน้าสาธารณะ จึงต้องตรงกับชนิดของช่องทาง */
  private ensureValidValue(type: string, value: string) {
    if (type === 'EMAIL' && !isEmail(value)) {
      throw new BadRequestException('รูปแบบอีเมลไม่ถูกต้อง');
    }
    if (type === 'PHONE' && !/^\+?[\d\s()-]{3,30}$/.test(value)) {
      throw new BadRequestException('รูปแบบเบอร์โทรไม่ถูกต้อง');
    }
    if (
      type === 'LINK' &&
      !isURL(value, { protocols: ['http', 'https'], require_protocol: true })
    ) {
      throw new BadRequestException(
        'ลิงก์ต้องขึ้นต้นด้วย http:// หรือ https://',
      );
    }
  }

  /** รหัสอ้างอิงที่ยังไม่ถูกใช้: EMAIL, EMAIL_2, EMAIL_3, … */
  private async nextChannelCode(type: string): Promise<string> {
    const rows = await this.prisma.support_channels.findMany({
      where: { code: { startsWith: type }, is_active: true },
      select: { code: true },
    });
    const used = new Set(rows.map((row) => row.code));
    if (!used.has(type)) return type;
    let n = 2;
    while (used.has(`${type}_${n}`)) n += 1;
    return `${type}_${n}`;
  }

  private actorOf(actor: AuthUser) {
    return {
      id: actor.userId,
      name: actor.username,
      type: AUDIT_ACTOR_TYPE.USER,
    };
  }
}
