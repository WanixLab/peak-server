import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma, audit_log_details, audit_logs } from '@prisma/client';
import { nowLocal, toLocalTime } from '../../../common/time.util';
import {
  AUDIT_ACTION_TYPE,
  AUDIT_ACTOR_TYPE,
  AUDIT_EVENT,
  AUDIT_MODULE,
  AUDIT_RESULT,
  AUDIT_SOURCE_TYPE,
} from '../../../constants';
import { PrismaService } from '../../../database/prisma.service';
import { ServiceResponse } from '../../../response';
import { ListAuditLogsDto } from './dto/list-audit-logs.dto';
import { PurgeLogsDto } from './dto/purge-logs.dto';
import { AuditSnapshot, AuditSnapshotService } from './audit-snapshot.service';
import { toAuditLogModel } from './mapper/audit-log.mapper';
import type { AuditActorUserModel } from './entity/audit-log.model';
import type {
  AuditLogChange,
  RecordAuditLogInput,
} from './interfaces/record-audit-log.interface';
import { auditRequest, entityIdOf } from './utils/audit-context.util';
import {
  auditErrorMessage,
  auditResultOf,
  markAudited,
} from './utils/audit-result.util';
import {
  ENTITY_LABEL_FIELD,
  auditEntityLabel,
} from './utils/audit-summary.util';
import { auditInput, isSecretField } from './utils/audit-value.util';
import type { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';

const AUDIT_ALL_USER_TYPES = new Set(['ADMIN', 'SYSTEM_MANAGER']);

/** เข้า/ออกระบบไม่ได้แก้ข้อมูล จึงไม่ต้องถ่ายสภาพข้อมูลหรือเก็บสิ่งที่กรอก */
const SESSION_ACTIONS = new Set<string>([
  AUDIT_ACTION_TYPE.LOGIN,
  AUDIT_ACTION_TYPE.LOGOUT,
]);

/** คำตอบแบบประเมินและไฟล์นำเข้า: ไม่เก็บจาก request (อาจไม่ระบุตัวตน / มีข้อมูลส่วนบุคคล) */
const INPUT_OMIT = ['values', 'level_scores', 'rows'];

const UUID_LIST = /^[0-9a-f-]{36}(\n[0-9a-f-]{36})*$/i;

@Injectable()
export class AuditLogService {
  private readonly logger = new Logger(AuditLogService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly snapshots: AuditSnapshotService,
  ) {}

  // ==========================================================================
  // เขียน log — ให้ module อื่นเรียกใช้
  // ==========================================================================

  /** สภาพข้อมูลก่อนทำรายการ — เรียกก่อนแก้ แล้วส่งให้ record() */
  async snapshot(
    input: Pick<RecordAuditLogInput, 'actionType' | 'entityType' | 'entityId'>,
  ): Promise<AuditSnapshot | null> {
    if (SESSION_ACTIONS.has(input.actionType)) return null;
    return this.snapshots.take(input.entityType, input.entityId);
  }

  /**
   * ชื่อข้อมูล + รายการที่เปลี่ยน
   *
   * - สำเร็จ     เทียบสภาพก่อน/หลังจากฐานข้อมูล (สร้าง = ค่าใหม่ทั้งหมด, ลบ = ค่าเดิมทั้งหมด)
   * - ไม่สำเร็จ  เก็บข้อมูลที่ผู้ใช้กรอกมา
   */
  private async describe(
    input: RecordAuditLogInput,
    succeeded: boolean,
    before: AuditSnapshot | null,
  ): Promise<{ label: string | null; changes: AuditLogChange[] }> {
    const explicit = input.changes ?? [];
    if (SESSION_ACTIONS.has(input.actionType)) {
      return { label: null, changes: explicit };
    }
    const after = await this.snapshot(input);
    const label = before?.label ?? after?.label ?? null;
    const extra = input.extraChanges ?? [];
    const typed = () =>
      Object.entries(auditInput(auditRequest.getStore()?.body, INPUT_OMIT)).map(
        ([field, newValue]) => ({ field, newValue }),
      );

    if (!succeeded) {
      const changes = typed();
      return { label, changes: changes.length ? changes : explicit };
    }

    const creating = input.actionType === AUDIT_ACTION_TYPE.CREATE;
    if (!before && !(creating && after)) {
      return {
        label,
        changes: [...(explicit.length ? explicit : typed()), ...extra],
      };
    }

    const removed =
      input.actionType === AUDIT_ACTION_TYPE.DELETE && !after?.active;
    const old = before?.values ?? {};
    const next = removed ? {} : (after?.values ?? {});
    const changes: AuditLogChange[] = [
      ...new Set([...Object.keys(old), ...Object.keys(next)]),
    ]
      .map((field) => ({
        field,
        oldValue: old[field] || null,
        newValue: next[field] || null,
      }))
      .filter((change) => change.oldValue !== change.newValue);
    return {
      label,
      changes: [
        ...changes,
        ...explicit.filter((change) => isSecretField(change.field)),
        ...extra,
      ],
    };
  }

  private async detailRows(
    input: RecordAuditLogInput,
    succeeded: boolean,
    before: AuditSnapshot | null,
  ) {
    try {
      const { label, changes } = await this.describe(input, succeeded, before);
      const resolved = await this.snapshots.resolveReferences(changes);
      // รายการ id ที่แปลงเป็นชื่อไม่ได้ อ่านไม่รู้เรื่อง → บอกจำนวนแทน
      const readable = (value?: string | null) =>
        value?.includes('\n') && UUID_LIST.test(value)
          ? `${value.split('\n').length} รายการ`
          : (value ?? null);
      return [
        ...(label ? [{ field: ENTITY_LABEL_FIELD, newValue: label }] : []),
        ...resolved,
      ].map((change: AuditLogChange) => ({
        field_name: change.field.slice(0, 255),
        old_value: readable(change.oldValue),
        new_value: readable(change.newValue),
      }));
    } catch (error) {
      this.logger.warn(
        `Failed to describe audit log (${input.eventCode}): ` +
          (error instanceof Error ? error.message : String(error)),
      );
      return [];
    }
  }

  /**
   * บันทึก audit log 1 รายการ (พร้อม field changes ถ้ามี)
   * before = สภาพข้อมูลก่อนแก้ (จาก snapshot()) ใช้บอกว่าอะไรเปลี่ยนจากอะไร
   *
   * ออกแบบให้ "ไม่มีวันทำให้ action หลักล้ม" — ถ้าเขียน log พลาด
   * จะแค่ warn ไม่ throw ต่อ
   */
  async record(
    input: RecordAuditLogInput,
    before: AuditSnapshot | null = null,
  ): Promise<void> {
    const result =
      input.result ??
      (input.status === false ? AUDIT_RESULT.FAILED : AUDIT_RESULT.SUCCESS);
    const details = await this.detailRows(
      input,
      result === AUDIT_RESULT.SUCCESS,
      before,
    );
    try {
      await this.prisma.audit_logs.create({
        data: {
          event_code: input.eventCode,
          event_name: input.eventName,
          module_code: input.moduleCode,
          module_name: input.moduleName,
          action_type: input.actionType,
          entity_type: input.entityType,
          entity_id: input.entityId,
          description: input.description,
          actor_type: input.actor?.type ?? AUDIT_ACTOR_TYPE.USER,
          actor_id: input.actor?.id,
          actor_name: input.actor?.name,
          source_type: input.sourceType ?? AUDIT_SOURCE_TYPE.WEB,
          status: result === AUDIT_RESULT.SUCCESS,
          result,
          created_at: nowLocal(),
          audit_log_details: details.length ? { create: details } : undefined,
        },
      });
    } catch (error) {
      this.logger.warn(
        `Failed to write audit log (${input.eventCode}): ` +
          (error instanceof Error ? error.message : String(error)),
      );
    }
  }

  /**
   * ครอบการทำงาน 1 อย่าง แล้วบันทึก audit "ทั้งสำเร็จและล้มเหลว" อัตโนมัติ
   *
   * - สำเร็จ  → record(status = true)  (entityId ดึงจากผลลัพธ์ได้ผ่าน resolveEntityId)
   * - ล้มเหลว → record(status = false) พร้อม error message แล้ว throw ต่อ
   *
   * ใช้กับทุก mutation ที่อยากเก็บ log (ยกเว้น event ที่ซ้ำกับ auth_log)
   *
   * @example
   * return this.auditLog.track(
   *   { eventCode: 'USER_CREATED', eventName: '...', moduleCode: 'USER',
   *     actionType: AUDIT_ACTION_TYPE.CREATE, entityType: 'user' },
   *   () => this.prisma.user.create({ ... }),
   *   (user) => user.id,
   * );
   */
  async track<T>(
    input: Omit<RecordAuditLogInput, 'status' | 'result'>,
    action: () => Promise<T>,
    resolveEntityId?: (result: T) => string | undefined,
    resolveChanges?: (result: T) => AuditLogChange[],
  ): Promise<T> {
    const before = await this.snapshot(input);
    try {
      const result = await action();
      await this.record(
        {
          ...input,
          result: AUDIT_RESULT.SUCCESS,
          entityId:
            resolveEntityId?.(result) ?? input.entityId ?? entityIdOf(result),
          extraChanges: resolveChanges?.(result),
        },
        before,
      );
      return result;
    } catch (error) {
      const message = auditErrorMessage(error);
      await this.record(
        {
          ...input,
          result: auditResultOf(error),
          description: input.description
            ? `${input.description} — error: ${message}`
            : `error: ${message}`,
        },
        before,
      );
      markAudited(error);
      throw error;
    }
  }

  // ==========================================================================
  // ดึง log — ไว้แสดงในระบบ
  // ==========================================================================

  /** แคตตาล็อก module/event ทั้งหมด — ให้หน้าบ้านเอาไปทำ dropdown/แสดงชื่อ */
  catalog() {
    return ServiceResponse.ok(
      {
        modules: AUDIT_MODULE,
        events: Object.values(AUDIT_EVENT),
      },
      'Audit catalog retrieved successfully',
    );
  }

  /** 1) ดึงรายการทั้งหมด + filter หลายแบบ */
  async findAll(query: ListAuditLogsDto, actor: AuthUser) {
    const result = await this.fetchLogs(
      await this.visibleWhere(query, actor),
      query,
    );
    return ServiceResponse.ok(result, 'Audit logs retrieved successfully');
  }

  /** 2) ดึง log 1 รายการพร้อมรายละเอียด field ที่เปลี่ยน */
  async findOne(id: string, actor: AuthUser) {
    const log = await this.prisma.audit_logs.findFirst({
      where: {
        id: this.parseId(id),
        ...(await this.visibilityWhere(actor)),
      },
      include: { audit_log_details: { orderBy: { id: 'asc' } } },
    });
    if (!log) {
      throw new NotFoundException('Audit log not found');
    }
    const actors = await this.actorUsers([log.actor_id]);
    const [named] = await this.withNames([log]);
    return ServiceResponse.ok(
      toAuditLogModel(named, actors.get(log.actor_id ?? '') ?? null, true),
      'Audit log retrieved successfully',
    );
  }

  /** 3) ประวัติการกระทำของ record หนึ่ง ๆ (เช่น timeline ของ user คนหนึ่ง) */
  async findByEntity(
    entityType: string,
    entityId: string,
    query: ListAuditLogsDto,
    actor: AuthUser,
  ) {
    const where: Prisma.audit_logsWhereInput = {
      ...(await this.visibleWhere(query, actor)),
      entity_type: entityType,
      entity_id: entityId,
    };
    const items = await this.fetchLogs(where, query);
    return ServiceResponse.ok(items, 'Entity history retrieved successfully');
  }

  /** 4) กิจกรรมทั้งหมดของผู้กระทำคนหนึ่ง (เช่น admin คนนี้ทำอะไรบ้าง) */
  async findByActor(actorId: string, query: ListAuditLogsDto, actor: AuthUser) {
    const where: Prisma.audit_logsWhereInput = {
      ...this.buildWhere(query),
      actor_id: actorId,
      ...(await this.visibilityWhere(actor)),
    };
    const items = await this.fetchLogs(where, query);
    return ServiceResponse.ok(items, 'Actor activity retrieved successfully');
  }

  // ==========================================================================
  // helpers
  // ==========================================================================

  // สร้าง where จาก filter ต่าง ๆ (ใช้ร่วมกันทุก query)
  private buildWhere(query: ListAuditLogsDto): Prisma.audit_logsWhereInput {
    const where: Prisma.audit_logsWhereInput = {};

    if (query.module_code) where.module_code = query.module_code;
    if (query.event_code) where.event_code = query.event_code;
    if (query.action_type) where.action_type = query.action_type;
    if (query.entity_type) where.entity_type = query.entity_type;
    if (query.actor_id) where.actor_id = query.actor_id;
    if (query.status !== undefined) where.status = query.status;
    if (query.result) where.result = query.result;

    if (query.from || query.to) {
      // created_at เก็บเป็นเวลาไทย (shifted) → แปลง input ให้อยู่ frame เดียวกัน
      where.created_at = {};
      if (query.from) where.created_at.gte = toLocalTime(new Date(query.from));
      if (query.to) where.created_at.lte = toLocalTime(new Date(query.to));
    }

    if (query.search) {
      where.OR = [
        { event_code: { contains: query.search, mode: 'insensitive' } },
        { event_name: { contains: query.search, mode: 'insensitive' } },
        { description: { contains: query.search, mode: 'insensitive' } },
        { actor_name: { contains: query.search, mode: 'insensitive' } },
        { actor_id: { contains: query.search, mode: 'insensitive' } },
        { entity_id: { contains: query.search, mode: 'insensitive' } },
        {
          audit_log_details: {
            some: {
              OR: [
                { old_value: { contains: query.search, mode: 'insensitive' } },
                { new_value: { contains: query.search, mode: 'insensitive' } },
              ],
            },
          },
        },
      ];
    }

    return where;
  }

  private async visibleWhere(
    query: ListAuditLogsDto,
    actor: AuthUser,
  ): Promise<Prisma.audit_logsWhereInput> {
    return {
      ...this.buildWhere(query),
      ...(await this.visibilityWhere(actor)),
    };
  }

  // ==========================================================================
  // ล้าง log — เครื่องมือ dev/tester (เฉพาะ ADMIN)
  // ==========================================================================

  /** นับจำนวน log ในช่วงเวลา (ใช้แสดงก่อนกดลบ) */
  async purgeSummary(query: PurgeLogsDto, actor: AuthUser) {
    await this.assertAdmin(actor);
    const created_at = this.purgeRange(query);
    const [audit, auth, oldest] = await Promise.all([
      this.prisma.audit_logs.count({ where: { created_at } }),
      this.prisma.user_auth_logs.count({ where: { created_at } }),
      this.prisma.audit_logs.findFirst({
        orderBy: { created_at: 'asc' },
        select: { created_at: true },
      }),
    ]);
    return ServiceResponse.ok(
      { audit, auth, oldest_audit_at: oldest?.created_at ?? null },
      'Log summary retrieved successfully',
    );
  }

  /** ลบ log ในช่วงเวลา (audit_log_details ถูกลบตามไปด้วย) */
  async purge(query: PurgeLogsDto, actor: AuthUser) {
    await this.assertAdmin(actor);
    const created_at = this.purgeRange(query);
    const target = query.target ?? 'all';
    const result = await this.prisma.$transaction(async (tx) => {
      let audit = 0;
      let auth = 0;
      if (target !== 'auth') {
        await tx.audit_log_details.deleteMany({
          where: { audit_logs: { created_at } },
        });
        audit = (await tx.audit_logs.deleteMany({ where: { created_at } }))
          .count;
      }
      if (target !== 'audit') {
        auth = (await tx.user_auth_logs.deleteMany({ where: { created_at } }))
          .count;
      }
      return { audit, auth };
    });
    this.logger.warn(
      `Logs purged by ${actor.username}: audit=${result.audit} auth=${result.auth}`,
    );
    return ServiceResponse.ok(result, 'Logs purged successfully');
  }

  private purgeRange(query: PurgeLogsDto): Prisma.DateTimeFilter {
    const range: Prisma.DateTimeFilter = {};
    if (query.from) range.gte = toLocalTime(new Date(query.from));
    if (query.to) range.lte = toLocalTime(new Date(query.to));
    if (range.gte && range.lte && range.gte > range.lte) {
      throw new BadRequestException('from must be before to');
    }
    return range;
  }

  private async assertAdmin(actor: AuthUser): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: actor.userId },
      select: { user_types: { select: { code: true } } },
    });
    if (user?.user_types.code.toUpperCase() !== 'ADMIN') {
      throw new ForbiddenException('Only ADMIN can purge logs');
    }
  }

  /** ผู้ดูแลเห็นทั้งหมด ส่วน user type อื่นถูกบังคับให้เห็นเฉพาะ actor_id ของตัวเอง */
  private async visibilityWhere(
    actor: AuthUser,
  ): Promise<Prisma.audit_logsWhereInput> {
    const user = await this.prisma.user.findUnique({
      where: { id: actor.userId },
      select: { user_types: { select: { code: true } } },
    });
    if (!user) throw new UnauthorizedException('User no longer exists');

    const userType = user.user_types.code.toUpperCase();
    return AUDIT_ALL_USER_TYPES.has(userType) ? {} : { actor_id: actor.userId };
  }

  // ดึง log เรียงใหม่สุดก่อน พร้อมยอดสรุปตามสิทธิ์และตัวกรองเดียวกับรายการ
  private async fetchLogs(
    where: Prisma.audit_logsWhereInput,
    query: ListAuditLogsDto,
  ) {
    const [rows, total, success, warning, failed] = await Promise.all([
      this.prisma.audit_logs.findMany({
        where,
        orderBy: auditOrderBy(query),
        skip: query.page * query.page_size,
        take: query.page_size,
        include: { audit_log_details: { orderBy: { id: 'asc' } } },
      }),
      this.prisma.audit_logs.count({ where }),
      this.prisma.audit_logs.count({
        where: { AND: [where, { result: AUDIT_RESULT.SUCCESS }] },
      }),
      this.prisma.audit_logs.count({
        where: { AND: [where, { result: AUDIT_RESULT.WARNING }] },
      }),
      this.prisma.audit_logs.count({
        where: { AND: [where, { result: AUDIT_RESULT.FAILED }] },
      }),
    ]);
    const [actors, named] = await Promise.all([
      this.actorUsers(rows.map((row) => row.actor_id)),
      this.withNames(rows),
    ]);
    return {
      items: named.map((row) =>
        toAuditLogModel(row, actors.get(row.actor_id ?? '') ?? null),
      ),
      total_count: total,
      summary: {
        total,
        success,
        warning,
        failed,
      },
    };
  }

  /** log เก่าเก็บค่าเป็น id และไม่มีชื่อข้อมูล → เติมชื่อให้ก่อนแสดง */
  private async withNames(
    rows: (audit_logs & { audit_log_details: audit_log_details[] })[],
  ) {
    const unnamed = rows.filter(
      (row) => !auditEntityLabel(row, row.audit_log_details),
    );
    const [resolved, labels] = await Promise.all([
      this.snapshots.resolveReferences(
        rows.flatMap((row) =>
          row.audit_log_details.map((detail) => ({
            id: detail.id,
            field: detail.field_name,
            oldValue: detail.old_value,
            newValue: detail.new_value,
          })),
        ),
      ),
      this.snapshots.currentLabels(
        unnamed.map((row) => ({ type: row.entity_type, id: row.entity_id })),
      ),
    ]);
    const byId = new Map(resolved.map((item) => [item.id, item]));
    return rows.map((row) => {
      const details = row.audit_log_details.map((detail) => ({
        ...detail,
        old_value: byId.get(detail.id)?.oldValue ?? null,
        new_value: byId.get(detail.id)?.newValue ?? null,
      }));
      const label = unnamed.includes(row)
        ? labels.get(row.entity_id ?? '')
        : undefined;
      if (label) {
        details.push({
          id: 0n,
          audit_log_id: row.id,
          field_name: ENTITY_LABEL_FIELD,
          old_value: null,
          new_value: label,
        });
      }
      return { ...row, audit_log_details: details };
    });
  }

  /** ประเภทผู้ใช้/รูปของผู้ดำเนินการ (actor_id อาจไม่ใช่ uuid เช่น log ของระบบ) */
  private async actorUsers(ids: (string | null)[]) {
    const uuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const unique = [
      ...new Set(ids.filter((id): id is string => !!id && uuid.test(id))),
    ];
    const map = new Map<string, AuditActorUserModel>();
    if (!unique.length) return map;
    const users = await this.prisma.user.findMany({
      where: { id: { in: unique } },
      select: {
        id: true,
        email: true,
        profile_url: true,
        user_types: { select: { code: true, name: true } },
      },
    });
    for (const user of users) {
      map.set(user.id, {
        email: user.email,
        profile_url: user.profile_url,
        user_type_code: user.user_types?.code ?? null,
        user_type_name: user.user_types?.name ?? null,
      });
    }
    return map;
  }

  // แปลง id (string) → BigInt สำหรับ query (audit_logs.id เป็น BigInt)
  private parseId(id: string): bigint {
    if (!/^\d+$/.test(id)) {
      throw new BadRequestException('Invalid audit log id');
    }
    return BigInt(id);
  }
}

const AUDIT_SORT_FIELDS = new Set([
  'created_at',
  'event_name',
  'action_type',
  'actor_name',
  'source_type',
  'status',
  'result',
]);

/** ลำดับ log ตามหัวคอลัมน์ที่กด — ไม่ระบุ = ใหม่สุดก่อน */
function auditOrderBy(
  query: ListAuditLogsDto,
): Prisma.audit_logsOrderByWithRelationInput[] {
  if (!query.sort_field || !AUDIT_SORT_FIELDS.has(query.sort_field))
    return [{ created_at: 'desc' }];
  return [{ [query.sort_field]: query.sort_dir }, { created_at: 'desc' }];
}
