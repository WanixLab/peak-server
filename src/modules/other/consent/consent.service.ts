import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { nowLocal } from '../../../common/time.util';
import { AUDIT_ACTOR_TYPE, AUDIT_EVENT } from '../../../constants';
import { PrismaService } from '../../../database/prisma.service';
import { ServiceResponse } from '../../../response';
import { AuditLogService } from '../../activity-logs/audit-log/audit-log.service';
import { auditChanges } from '../../activity-logs/audit-log/utils/audit-diff.util';
import { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import {
  ConsentResponseQueryDto,
  ConsentTopicQueryDto,
  CreateConsentTopicDto,
  SubmitConsentsDto,
  UpdateConsentTopicDto,
} from './dto/consent-topic.dto';
import {
  ConsentResponseModel,
  ConsentTopicModel,
  PagedConsentResponseModel,
  PagedConsentTopicModel,
  PendingConsentModel,
} from './entity/consent.model';

const topicSelect = {
  id: true,
  code: true,
  title: true,
  content: true,
  version: true,
  is_required: true,
  is_published: true,
  sort_order: true,
  created_by: true,
  created_at: true,
  updated_by: true,
  updated_at: true,
} satisfies Prisma.consent_topicsSelect;

type TopicRow = Prisma.consent_topicsGetPayload<{ select: typeof topicSelect }>;

const SORT_FIELDS = ['sort_order', 'code', 'title', 'version', 'created_at'];

export interface ConsentRequestMeta {
  ip?: string;
  userAgent?: string;
}

/**
 * ความยินยอม (PDPA)
 * - ผู้ดูแลจัดการหัวข้อ (consent_topics) ที่เมนู /settings/consent
 * - ผู้ใช้ต้องตอบทุกหัวข้อที่เผยแพร่ในเวอร์ชันปัจจุบันก่อนใช้ระบบ
 * - คำตอบเก็บแบบเพิ่มอย่างเดียว (user_consents) เพื่อใช้เป็นหลักฐาน
 */
@Injectable()
export class ConsentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  // ==========================================================================
  // ผู้ดูแล
  // ==========================================================================

  async findAll(
    query: ConsentTopicQueryDto,
  ): Promise<ServiceResponse<PagedConsentTopicModel>> {
    const where: Prisma.consent_topicsWhereInput = { is_active: true };
    if (query.visibility === 'published') where.is_published = true;
    if (query.visibility === 'hidden') where.is_published = false;
    if (query.keyword) {
      where.OR = [
        { code: { contains: query.keyword, mode: 'insensitive' } },
        { title: { contains: query.keyword, mode: 'insensitive' } },
      ];
    }
    const field =
      query.sort_field && SORT_FIELDS.includes(query.sort_field)
        ? query.sort_field
        : 'sort_order';

    const [rows, total_count] = await Promise.all([
      this.prisma.consent_topics.findMany({
        where,
        select: topicSelect,
        orderBy: [{ [field]: query.sort_dir }, { created_at: 'asc' }],
        skip: query.page * query.page_size,
        take: query.page_size,
      }),
      this.prisma.consent_topics.count({ where }),
    ]);

    return ServiceResponse.ok(
      { items: await this.withCounts(rows), total_count },
      'Consent topics retrieved successfully',
    );
  }

  async findOne(id: string): Promise<ServiceResponse<ConsentTopicModel>> {
    return ServiceResponse.ok(
      await this.getModel(id),
      'Consent topic retrieved successfully',
    );
  }

  async create(
    dto: CreateConsentTopicDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<ConsentTopicModel>> {
    await this.ensureUniqueCode(dto.code);
    const created = await this.auditLog.track(
      {
        ...AUDIT_EVENT.CONSENT_TOPIC_CREATED,
        description: `code=${dto.code}`,
        actor: this.actorOf(actor),
      },
      () =>
        this.prisma.consent_topics.create({
          data: {
            code: dto.code,
            title: dto.title,
            content: dto.content,
            is_required: dto.is_required ?? false,
            is_published: dto.is_published ?? true,
            sort_order: dto.sort_order ?? 1,
            version: dto.version ?? 1,
            created_by: actor.username,
            created_at: nowLocal(),
          },
          select: { id: true },
        }),
      (result) => result.id,
    );
    return ServiceResponse.created(
      await this.getModel(created.id),
      'Consent topic created successfully',
    );
  }

  /**
   * เวอร์ชันเปลี่ยน → ผู้ใช้ทุกคนถูกขอให้ยืนยันหัวข้อนี้ใหม่
   * - ส่ง version มา: ใช้ตามนั้น (ต่ำกว่าเวอร์ชันปัจจุบันไม่ได้ กันคำตอบเก่าถูกนับซ้ำ)
   *   ส่งเลขเดิมได้ เช่น แก้คำผิดโดยไม่ต้องให้ผู้ใช้ตอบใหม่
   * - ไม่ส่งมา: ขึ้นเวอร์ชันเองเมื่อชื่อหัวข้อ เนื้อหา หรือความจำเป็นเปลี่ยน
   */
  async update(
    id: string,
    dto: UpdateConsentTopicDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<ConsentTopicModel>> {
    const before = await this.prisma.consent_topics.findFirst({
      where: { id, is_active: true },
    });
    if (!before) throw new NotFoundException('Consent topic not found');
    if (dto.code && dto.code !== before.code) {
      await this.ensureUniqueCode(dto.code, id);
    }

    const changed = (key: 'title' | 'content' | 'is_required') =>
      dto[key] !== undefined && dto[key] !== before[key];
    const bump =
      changed('title') || changed('content') || changed('is_required');
    if (dto.version !== undefined && dto.version < before.version) {
      throw new BadRequestException(
        `เวอร์ชันต้องไม่ต่ำกว่าเวอร์ชันปัจจุบัน (v${before.version})`,
      );
    }
    const version = dto.version ?? (bump ? before.version + 1 : before.version);

    await this.auditLog.track(
      {
        ...AUDIT_EVENT.CONSENT_TOPIC_UPDATED,
        entityId: id,
        actor: this.actorOf(actor),
        changes: auditChanges(before, dto),
      },
      () =>
        this.prisma.consent_topics.update({
          where: { id },
          data: {
            ...dto,
            version,
            updated_at: nowLocal(),
            updated_by: actor.username,
          },
          select: { id: true },
        }),
    );

    return ServiceResponse.ok(
      await this.getModel(id),
      'Consent topic updated successfully',
    );
  }

  /** ลบแบบ soft delete — คำตอบเดิมของผู้ใช้ยังเก็บไว้เป็นหลักฐาน */
  async remove(id: string, actor: AuthUser): Promise<ServiceResponse<null>> {
    await this.auditLog.track(
      {
        ...AUDIT_EVENT.CONSENT_TOPIC_DELETED,
        entityId: id,
        actor: this.actorOf(actor),
      },
      async () => {
        await this.getRow(id);
        return this.prisma.consent_topics.update({
          where: { id },
          data: {
            is_active: false,
            updated_at: nowLocal(),
            updated_by: actor.username,
          },
          select: { id: true },
        });
      },
    );
    return ServiceResponse.empty('Consent topic deleted successfully');
  }

  /**
   * ใครให้ความยินยอมอะไรบ้าง — คำตอบล่าสุดของแต่ละคนต่อแต่ละหัวข้อ
   * ค้นจากชื่อ ชื่อผู้ใช้ หรืออีเมล เพื่อดูคำตอบทั้งหมดของคนหนึ่งคน
   */
  async findResponses(
    query: ConsentResponseQueryDto,
  ): Promise<ServiceResponse<PagedConsentResponseModel>> {
    const filters: Prisma.Sql[] = [Prisma.sql`t.is_active = true`];
    if (query.topic_id) {
      filters.push(Prisma.sql`t.id = ${query.topic_id}::uuid`);
    }
    if (query.keyword) {
      const like = `%${query.keyword}%`;
      filters.push(
        Prisma.sql`(u.name ILIKE ${like} OR u.username ILIKE ${like} OR u.email ILIKE ${like})`,
      );
    }
    if (query.answer === 'accepted') {
      filters.push(
        Prisma.sql`x.is_accepted = true AND x.topic_version = t.version`,
      );
    } else if (query.answer === 'declined') {
      filters.push(
        Prisma.sql`x.is_accepted = false AND x.topic_version = t.version`,
      );
    } else if (query.answer === 'outdated') {
      filters.push(Prisma.sql`x.topic_version <> t.version`);
    }

    const base = Prisma.sql`
      FROM (
        SELECT DISTINCT ON (uc.user_id, uc.consent_topic_id) uc.*
        FROM user_consents uc
        ORDER BY uc.user_id, uc.consent_topic_id, uc.responded_at DESC
      ) x
      JOIN consent_topics t ON t.id = x.consent_topic_id
      JOIN users u ON u.id = x.user_id
      LEFT JOIN user_types ut ON ut.id = u.user_type_id
      WHERE ${Prisma.join(filters, ' AND ')}
    `;

    const [rows, counted] = await Promise.all([
      this.prisma.$queryRaw<ConsentResponseModel[]>(Prisma.sql`
        SELECT x.id::text, x.user_id::text, u.username, u.name, u.email,
               u.profile_url, ut.code AS user_type_code, ut.name AS user_type_name,
               t.id::text AS topic_id, t.code AS topic_code, t.title AS topic_title,
               t.version AS topic_current_version, x.topic_version,
               x.is_accepted, x.ip_address, x.responded_at
        ${base}
        ORDER BY x.responded_at DESC, u.name ASC, t.sort_order ASC
        LIMIT ${query.page_size} OFFSET ${query.page * query.page_size}
      `),
      this.prisma.$queryRaw<{ total: bigint }[]>(
        Prisma.sql`SELECT count(*) AS total ${base}`,
      ),
    ]);

    return ServiceResponse.ok(
      { items: rows, total_count: Number(counted[0]?.total ?? 0) },
      'Consent responses retrieved successfully',
    );
  }

  // ==========================================================================
  // ผู้ใช้ที่ล็อกอินอยู่
  // ==========================================================================

  /** หัวข้อที่เผยแพร่แล้วและผู้ใช้ยังไม่ได้ตอบในเวอร์ชันปัจจุบัน */
  async findPending(
    actor: AuthUser,
  ): Promise<ServiceResponse<PendingConsentModel[]>> {
    const topics = await this.prisma.consent_topics.findMany({
      where: { is_active: true, is_published: true },
      select: topicSelect,
      orderBy: [{ sort_order: 'asc' }, { created_at: 'asc' }],
    });
    const latest = await this.latestAnswers(
      actor.userId,
      topics.map((t) => t.id),
    );

    const pending = topics
      .filter((topic) => {
        const answer = latest.get(topic.id);
        if (!answer || answer.topic_version !== topic.version) return true;
        return topic.is_required && !answer.is_accepted;
      })
      .map((topic) => ({
        id: topic.id,
        code: topic.code,
        title: topic.title,
        content: topic.content,
        version: topic.version,
        is_required: topic.is_required,
        previous_accepted: latest.get(topic.id)?.is_accepted ?? null,
      }));

    return ServiceResponse.ok(
      pending,
      'Pending consents retrieved successfully',
    );
  }

  async submit(
    dto: SubmitConsentsDto,
    actor: AuthUser,
    meta: ConsentRequestMeta,
  ): Promise<ServiceResponse<null>> {
    const ids = [...new Set(dto.answers.map((a) => a.topic_id))];
    if (ids.length !== dto.answers.length) {
      throw new BadRequestException('ตอบหัวข้อเดียวกันซ้ำไม่ได้');
    }
    const topics = await this.prisma.consent_topics.findMany({
      where: { id: { in: ids }, is_active: true, is_published: true },
      select: { id: true, version: true, is_required: true, title: true },
    });
    const byId = new Map(topics.map((t) => [t.id, t]));

    for (const answer of dto.answers) {
      const topic = byId.get(answer.topic_id);
      if (!topic) throw new NotFoundException('ไม่พบหัวข้อความยินยอม');
      if (topic.version !== answer.version) {
        throw new ConflictException(
          `หัวข้อ "${topic.title}" มีการแก้ไข กรุณาอ่านและตอบใหม่อีกครั้ง`,
        );
      }
      if (topic.is_required && !answer.is_accepted) {
        throw new BadRequestException(
          `กรุณายอมรับหัวข้อ "${topic.title}" เพื่อเริ่มใช้งานระบบ`,
        );
      }
    }

    const respondedAt = nowLocal();
    await this.auditLog.track(
      {
        ...AUDIT_EVENT.USER_CONSENT_SUBMITTED,
        entityId: actor.userId,
        description: dto.answers
          .map(
            (a) => `${a.topic_id}@v${a.version}=${a.is_accepted ? 'Y' : 'N'}`,
          )
          .join(' '),
        changes: dto.answers.map((a) => ({
          field: byId.get(a.topic_id)?.title ?? a.topic_id,
          newValue: a.is_accepted ? 'ยอมรับ' : 'ไม่ยอมรับ',
        })),
        actor: this.actorOf(actor),
      },
      () =>
        this.prisma.user_consents.createMany({
          data: dto.answers.map((a) => ({
            user_id: actor.userId,
            consent_topic_id: a.topic_id,
            topic_version: a.version,
            is_accepted: a.is_accepted,
            ip_address: meta.ip ? meta.ip.slice(0, 100) : null,
            user_agent: meta.userAgent ?? null,
            responded_at: respondedAt,
          })),
        }),
    );

    return ServiceResponse.empty('Consents saved successfully');
  }

  // ==========================================================================
  // helpers
  // ==========================================================================

  /** คำตอบล่าสุดของผู้ใช้ต่อหัวข้อ */
  private async latestAnswers(userId: string, topicIds: string[]) {
    const latest = new Map<
      string,
      { topic_version: number; is_accepted: boolean }
    >();
    if (topicIds.length === 0) return latest;
    const rows = await this.prisma.user_consents.findMany({
      where: { user_id: userId, consent_topic_id: { in: topicIds } },
      select: {
        consent_topic_id: true,
        topic_version: true,
        is_accepted: true,
      },
      orderBy: { responded_at: 'desc' },
    });
    for (const row of rows) {
      if (!latest.has(row.consent_topic_id)) {
        latest.set(row.consent_topic_id, row);
      }
    }
    return latest;
  }

  /** จำนวนผู้ใช้ที่ยอมรับ/ปฏิเสธเวอร์ชันปัจจุบัน (นับจากคำตอบล่าสุดของแต่ละคน) */
  private async withCounts(rows: TopicRow[]): Promise<ConsentTopicModel[]> {
    const counts = new Map<string, { accepted: number; declined: number }>();
    if (rows.length > 0) {
      const ids = rows.map((r) => r.id);
      const grouped = await this.prisma.$queryRaw<
        { topic_id: string; is_accepted: boolean; total: bigint }[]
      >(Prisma.sql`
        SELECT x.consent_topic_id::text AS topic_id, x.is_accepted, count(*) AS total
        FROM (
          SELECT DISTINCT ON (uc.user_id, uc.consent_topic_id)
                 uc.consent_topic_id, uc.topic_version, uc.is_accepted
          FROM user_consents uc
          WHERE uc.consent_topic_id = ANY(${ids}::uuid[])
          ORDER BY uc.user_id, uc.consent_topic_id, uc.responded_at DESC
        ) x
        JOIN consent_topics t
          ON t.id = x.consent_topic_id AND t.version = x.topic_version
        GROUP BY x.consent_topic_id, x.is_accepted
      `);
      for (const row of grouped) {
        const entry = counts.get(row.topic_id) ?? { accepted: 0, declined: 0 };
        if (row.is_accepted) entry.accepted = Number(row.total);
        else entry.declined = Number(row.total);
        counts.set(row.topic_id, entry);
      }
    }
    return rows.map((row) => ({
      ...row,
      accepted_count: counts.get(row.id)?.accepted ?? 0,
      declined_count: counts.get(row.id)?.declined ?? 0,
    }));
  }

  private async getRow(id: string): Promise<TopicRow> {
    const row = await this.prisma.consent_topics.findFirst({
      where: { id, is_active: true },
      select: topicSelect,
    });
    if (!row) throw new NotFoundException('Consent topic not found');
    return row;
  }

  private async getModel(id: string): Promise<ConsentTopicModel> {
    const [model] = await this.withCounts([await this.getRow(id)]);
    return model;
  }

  private async ensureUniqueCode(code: string, excludeId?: string) {
    const existing = await this.prisma.consent_topics.findFirst({
      where: {
        code,
        is_active: true,
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      select: { id: true },
    });
    if (existing) throw new ConflictException('รหัสหัวข้อนี้มีอยู่แล้ว');
  }

  private actorOf(actor: AuthUser) {
    return {
      id: actor.userId,
      name: actor.username,
      type: AUDIT_ACTOR_TYPE.USER,
    };
  }
}
