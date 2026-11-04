import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { nowLocal } from '../../../common/time.util';
import { AUDIT_ACTOR_TYPE, AUDIT_EVENT } from '../../../constants';
import { PrismaService } from '../../../database/prisma.service';
import { ServiceResponse } from '../../../response';
import { AuditLogService } from '../../activity-logs/audit-log/audit-log.service';
import { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import { FormBuilderService } from '../../form-management/form-builder/form-builder.service';
import { ListEvaluationHistoryDto } from './dto/list-evaluation-history.dto';
import { SaveMyEvaluationResponseDto } from './dto/save-my-evaluation-response.dto';
import { EvaluationHistoryModel } from './entity/evaluation-history.model';
import {
  MyEvaluationsModel,
  MyEvaluationTaskModel,
} from './entity/my-evaluation.model';
import { toEvaluationHistoryItem } from './mapper/evaluation-history.mapper';
import { toMyEvaluationTask } from './mapper/my-evaluation.mapper';
import { EvaluationScoringService } from './scoring/evaluation-scoring.service';
import {
  historySummarySelect,
  historyTaskSelect,
  historyWhere,
} from './select/evaluation-history.select';
import {
  myTaskSelect,
  myTaskWhere,
  MyTaskRow,
} from './select/my-evaluation.select';

/** สถานะของคำตอบ / งานประเมินระหว่างทำ และเมื่อส่งแล้ว */
const IN_PROGRESS_STATUS_CODE = 'IN_PROGRESS';
const SUBMITTED_STATUS_CODE = 'SUBMITTED';
/** ประเภทผู้ใช้ที่เห็นงานประเมินของทุกคน (ตรงกับ audit log) */
const SEE_ALL_USER_TYPES = new Set(['ADMIN', 'SYSTEM_MANAGER']);
/** ชนิดช่องที่ตอบด้วยตัวเลือก */
const OPTION_FIELD_TYPES = ['radio', 'dropdown', 'checkbox'];
/** การส่งคำตอบ + คิดคะแนน + สรุปผล ทำใน transaction เดียว จึงเผื่อเวลามากกว่าค่าเริ่มต้น 5 วินาที */
const SUBMIT_TRANSACTION_OPTIONS = { maxWait: 10_000, timeout: 20_000 };

@Injectable()
export class EvaluationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
    private readonly formBuilder: FormBuilderService,
    private readonly scoring: EvaluationScoringService,
  ) {}

  /**
   * ประวัติการประเมินที่ส่งแล้ว (เรียงล่าสุดก่อน) + แบ่งหน้า/ค้นหา/กรอง + ตัวเลขสรุปตามตัวกรอง
   * ผู้ใช้ทั่วไปเห็นเฉพาะที่ตัวเองส่ง ผู้ดูแลระบบ (ADMIN / SYSTEM_MANAGER) เห็นทั้งหมด
   */
  async findHistory(
    query: ListEvaluationHistoryDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<EvaluationHistoryModel>> {
    const seesAll = await this.seesAllTasks(actor.userId);
    const where = historyWhere(query, seesAll ? undefined : actor.userId);

    const [rows, total_count, all] = await Promise.all([
      this.prisma.evaluation_tasks.findMany({
        where,
        select: historyTaskSelect,
        orderBy: [{ completed_at: 'desc' }, { created_at: 'desc' }],
        skip: query.page * query.page_size,
        take: query.page_size,
      }),
      this.prisma.evaluation_tasks.count({ where }),
      this.prisma.evaluation_tasks.findMany({
        where,
        select: historySummarySelect,
      }),
    ]);

    const matches = all.map((row) => row.assignment_matches);
    return ServiceResponse.ok(
      {
        items: rows.map((row) => toEvaluationHistoryItem(row, actor.userId)),
        total_count,
        summary: {
          total: total_count,
          assignments: new Set(matches.map((m) => m.assignment_id)).size,
          targets: new Set(matches.map((m) => m.assignment_target_id)).size,
          evaluators: new Set(
            matches.map((m) => m.assignment_evaluators.user_id),
          ).size,
        },
      },
      'Evaluation history retrieved successfully',
    );
  }

  /**
   * งานที่ผู้ใช้ต้องประเมิน + schema ของแบบฟอร์มที่งานเหล่านั้นใช้
   * ผู้ดูแลระบบ (ADMIN / SYSTEM_MANAGER) เห็นงานของทุกคน แต่ประเมินได้เฉพาะงานของตัวเอง
   */
  async findMine(
    actor: AuthUser,
  ): Promise<ServiceResponse<MyEvaluationsModel>> {
    const seesAll = await this.seesAllTasks(actor.userId);
    const rows = await this.prisma.evaluation_tasks.findMany({
      where: myTaskWhere(seesAll ? undefined : actor.userId),
      select: myTaskSelect,
      orderBy: { created_at: 'desc' },
    });

    const hidden = await this.hiddenFieldsOf(rows);
    const levelCriteria = await this.levelCriteriaOf(rows);
    const versionIds = [
      ...new Set(
        rows.map(
          (r) => r.assignment_matches.evaluation_assignments.form_version_id,
        ),
      ),
    ];

    return ServiceResponse.ok(
      {
        tasks: rows.map((row) =>
          toMyEvaluationTask(
            row,
            hidden.get(row.id) ?? [],
            actor.userId,
            levelCriteria.get(row.id) ?? [],
          ),
        ),
        form_versions: await this.formVersionsOf(versionIds),
      },
      'My evaluations retrieved successfully',
    );
  }

  /**
   * บันทึกร่าง / ส่งการประเมิน — ทำได้เฉพาะงานที่ผู้ใช้อยู่ในรายชื่อผู้ประเมิน
   * (ผู้ดูแลระบบก็เช่นกัน) ในช่วงเวลาที่เปิดประเมิน และยังไม่ได้ส่ง
   */
  async saveResponse(
    taskId: string,
    dto: SaveMyEvaluationResponseDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<MyEvaluationTaskModel>> {
    const task = await this.getMyTaskRow(taskId, actor.userId);
    const assignment = task.assignment_matches.evaluation_assignments;
    const now = nowLocal();
    if (now < assignment.start_at) {
      throw new BadRequestException('This evaluation is not open yet');
    }
    if (now > assignment.due_at) {
      throw new BadRequestException('This evaluation is already closed');
    }
    // คำตอบล่าสุด (attempt สูงสุด) — ถ้าส่งไปแล้ว การบันทึกครั้งนี้คือการเริ่ม attempt ใหม่
    const current = task.evaluation_responses[0];
    const submittedCount = task._count.evaluation_responses;
    if (current?.submitted_at) {
      if (!assignment.can_resubmit) {
        throw new BadRequestException('This evaluation was already submitted');
      }
      if (submittedCount >= assignment.max_attempts) {
        throw new BadRequestException(
          `This evaluation can be submitted at most ${assignment.max_attempts} times`,
        );
      }
    }
    const draft = current && !current.submitted_at ? current : null;
    const nextAttempt = (current?.attempt_no ?? 0) + 1;

    const hidden = new Set(
      (await this.hiddenFieldsOf([task])).get(task.id) ?? [],
    );
    const values = await this.validateValues(
      dto,
      assignment.form_version_id,
      hidden,
    );

    const [inProgressId, submittedId] = await Promise.all([
      this.requireStatusId(IN_PROGRESS_STATUS_CODE),
      this.requireStatusId(SUBMITTED_STATUS_CODE),
    ]);
    const statusId = dto.submit ? submittedId : inProgressId;
    const created = { created_by: actor.username, created_at: now };
    const changed = { updated_by: actor.username, updated_at: now };

    const write = () =>
      this.prisma.$transaction(async (tx) => {
        // ฉบับร่างที่ค้างอยู่ใช้ต่อ / ไม่มีหรือส่งไปแล้ว = สร้าง attempt ใหม่ (คำตอบครั้งก่อนเก็บไว้ตามเดิม)
        const response =
          draft ??
          (await tx.evaluation_responses.create({
            data: {
              status_id: statusId,
              evaluation_task_id: task.id,
              attempt_no: nextAttempt,
              started_at: now,
              ...created,
            },
            select: { id: true },
          }));

        // แทนคำตอบเดิมทั้งชุดด้วยชุดใหม่
        await tx.evaluation_response_options.updateMany({
          where: {
            is_active: true,
            evaluation_response_values: { evaluation_response_id: response.id },
          },
          data: { is_active: false, ...changed },
        });
        await tx.evaluation_response_values.updateMany({
          where: { is_active: true, evaluation_response_id: response.id },
          data: { is_active: false, ...changed },
        });

        const valueRows =
          await tx.evaluation_response_values.createManyAndReturn({
            data: values.map((value) => ({
              evaluation_response_id: response.id,
              field_id: value.field_id,
              option_id:
                value.option_ids.length === 1 ? value.option_ids[0] : null,
              value_text: value.value_text ?? null,
              value_number: value.value_number ?? null,
              value_boolean: value.value_boolean ?? null,
              ...created,
            })),
            select: { id: true, field_id: true },
          });
        const valueIdOf = new Map(valueRows.map((v) => [v.field_id, v.id]));
        await tx.evaluation_response_options.createMany({
          data: values.flatMap((value) =>
            value.option_ids.map((option_id) => ({
              response_value_id: valueIdOf.get(value.field_id) as string,
              option_id,
              ...created,
            })),
          ),
        });

        await tx.evaluation_responses.update({
          where: { id: response.id },
          data: {
            status_id: statusId,
            submitted_at: dto.submit ? now : null,
            ...changed,
          },
          select: { id: true },
        });
        // ร่างของการส่งซ้ำไม่เปลี่ยนสถานะงาน — งานยังถือว่าส่งแล้วด้วยคำตอบครั้งก่อน
        const keepSubmitted = !dto.submit && submittedCount > 0;
        await tx.evaluation_tasks.update({
          where: { id: task.id },
          data: keepSubmitted
            ? changed
            : {
                status_id: statusId,
                started_at: task.started_at ?? now,
                completed_at: dto.submit ? now : null,
                ...changed,
              },
          select: { id: true },
        });

        // คิดคะแนนทุกครั้งเพื่อเก็บระดับที่เลือกไว้กับร่างด้วย
        // ส่งแล้ว -> สรุปผลของเป้าหมายใหม่
        const scoringActor = { username: actor.username, now };
        await this.scoring.scoreResponse(
          tx,
          task.id,
          response.id,
          scoringActor,
          {
            levelScores: dto.level_scores,
            requireAllLevels: dto.submit,
          },
        );
        if (dto.submit) {
          await this.scoring.recalculateResult(
            tx,
            assignment.id,
            task.assignment_matches.assignment_target_id,
            scoringActor,
          );
        }
      }, SUBMIT_TRANSACTION_OPTIONS);

    if (dto.submit) {
      await this.auditLog.track(
        {
          ...AUDIT_EVENT.EVALUATION_RESPONSE_SUBMITTED,
          entityId: task.id,
          description: `assignment=${assignment.title}`,
          actor: this.actorOf(actor),
        },
        write,
      );
    } else {
      await write();
    }

    const saved = await this.getMyTaskRow(taskId, actor.userId);
    return ServiceResponse.ok(
      toMyEvaluationTask(
        saved,
        (await this.hiddenFieldsOf([saved])).get(saved.id) ?? [],
        actor.userId,
        (await this.levelCriteriaOf([saved])).get(saved.id) ?? [],
      ),
      dto.submit
        ? 'Evaluation submitted successfully'
        : 'Evaluation draft saved successfully',
    );
  }

  // ==========================================================================
  // helpers
  // ==========================================================================

  private actorOf(actor: AuthUser) {
    return {
      id: actor.userId,
      name: actor.username,
      type: AUDIT_ACTOR_TYPE.USER,
    };
  }

  private async seesAllTasks(userId: string): Promise<boolean> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, is_active: true },
      select: { user_types: { select: { code: true } } },
    });
    return SEE_ALL_USER_TYPES.has(user?.user_types.code.toUpperCase() ?? '');
  }

  private async requireStatusId(code: string): Promise<string> {
    const row = await this.prisma.statuses.findFirst({
      where: { code, is_active: true },
      select: { id: true },
    });
    if (!row) {
      throw new BadRequestException(`Unknown or inactive status code: ${code}`);
    }
    return row.id;
  }

  /** งานที่ผู้ใช้คนนี้เป็นผู้ประเมิน — งานของคนอื่น (รวมกรณีผู้ดูแลระบบ) จะไม่พบ */
  private async getMyTaskRow(
    taskId: string,
    userId: string,
  ): Promise<MyTaskRow & { started_at: Date | null }> {
    const row = await this.prisma.evaluation_tasks.findFirst({
      where: { id: taskId, ...myTaskWhere(userId) },
      select: { ...myTaskSelect, started_at: true },
    });
    if (!row) throw new NotFoundException('Evaluation task not found');
    return row;
  }

  /**
   * ช่องที่ผู้ประเมินไม่ต้องตอบ (แบ่งหัวข้อ) = ช่องที่ผูกกับหัวข้อของเกณฑ์
   * แต่ไม่อยู่ในหัวข้อที่ผู้ประเมินคนนี้ได้รับ — ได้ทุกหัวข้อ = ไม่ซ่อนอะไร
   */
  private async hiddenFieldsOf(
    rows: MyTaskRow[],
  ): Promise<Map<string, string[]>> {
    const mine = new Map(
      rows.map((row) => [
        row.id,
        row.assignment_matches.assignment_evaluators.assignment_evaluator_criteria.map(
          (c) => c.rubric_criteria,
        ),
      ]),
    );
    const rubricIds = [
      ...new Set(
        [...mine.values()].flatMap((criteria) =>
          criteria.map((c) => c.rubric_id),
        ),
      ),
    ];
    const allCriteria = rubricIds.length
      ? await this.prisma.rubric_criteria.findMany({
          where: {
            rubric_id: { in: rubricIds },
            is_active: true,
            field_id: { not: null },
          },
          select: { rubric_id: true, field_id: true },
        })
      : [];

    return new Map(
      rows.map((row) => {
        const own = mine.get(row.id) ?? [];
        if (own.length === 0) return [row.id, []];
        const ownFields = new Set(own.map((c) => c.field_id));
        const hidden = allCriteria
          .filter(
            (c) =>
              c.rubric_id === own[0].rubric_id &&
              c.field_id &&
              !ownFields.has(c.field_id),
          )
          .map((c) => c.field_id as string);
        return [row.id, hidden];
      }),
    );
  }

  /**
   * เกณฑ์แบบ LEVEL ที่ผู้ประเมินของแต่ละงานต้องเลือกระดับ — ใช้ชุดเดียวกับการคิดคะแนน
   * (หัวข้อที่ได้รับ ถ้าไม่ได้แบ่งหัวข้อ = ทุกเกณฑ์ของ rubric แรกบน form version)
   */
  private async levelCriteriaOf(
    rows: MyTaskRow[],
  ): Promise<Map<string, string[]>> {
    const versionIds = [
      ...new Set(
        rows.map(
          (r) => r.assignment_matches.evaluation_assignments.form_version_id,
        ),
      ),
    ];
    const rubrics = await this.prisma.rubrics.findMany({
      where: { form_version_id: { in: versionIds }, is_active: true },
      orderBy: { created_at: 'asc' },
      select: {
        form_version_id: true,
        scoring_mode: true,
        rubric_criteria: { where: { is_active: true }, select: { id: true } },
      },
    });
    const firstRubricOf = new Map<string, (typeof rubrics)[number]>();
    for (const rubric of rubrics) {
      if (!firstRubricOf.has(rubric.form_version_id)) {
        firstRubricOf.set(rubric.form_version_id, rubric);
      }
    }
    return new Map(
      rows.map((row) => {
        const own =
          row.assignment_matches.assignment_evaluators.assignment_evaluator_criteria.map(
            (c) => c.rubric_criteria,
          );
        if (own.length) {
          return [
            row.id,
            own
              .filter((c) => c.rubrics.scoring_mode === 'LEVEL')
              .map((c) => c.id),
          ];
        }
        const rubric = firstRubricOf.get(
          row.assignment_matches.evaluation_assignments.form_version_id,
        );
        return [
          row.id,
          rubric?.scoring_mode === 'LEVEL'
            ? rubric.rubric_criteria.map((c) => c.id)
            : [],
        ];
      }),
    );
  }

  /** schema เต็มของแต่ละ form version (แบบเดียวกับ form-builder) + คำอธิบายแบบฟอร์ม */
  private async formVersionsOf(versionIds: string[]): Promise<object[]> {
    const versions = await Promise.all(
      versionIds.map(
        async (id) => (await this.formBuilder.getVersion(id)).data!,
      ),
    );
    const forms = await this.prisma.forms.findMany({
      where: { id: { in: versions.map((v) => v.form_id) } },
      select: { id: true, description: true },
    });
    const descriptionOf = new Map(forms.map((f) => [f.id, f.description]));
    return versions.map((version) => ({
      ...version,
      forms: {
        ...version.forms,
        description: descriptionOf.get(version.form_id) ?? null,
      },
    }));
  }

  /** ตรวจว่าทุกช่องอยู่ในแบบฟอร์มนี้ ไม่ใช่ช่องที่ถูกซ่อน และตัวเลือกเป็นของช่องนั้น */
  private async validateValues(
    dto: SaveMyEvaluationResponseDto,
    formVersionId: string,
    hidden: Set<string>,
  ) {
    const fields = await this.prisma.form_fields.findMany({
      where: {
        is_active: true,
        form_sections: { form_version_id: formVersionId, is_active: true },
      },
      select: {
        id: true,
        field_type: true,
        form_field_options: {
          where: { is_active: true },
          select: { id: true },
        },
      },
    });
    const fieldOf = new Map(fields.map((f) => [f.id, f]));

    const seen = new Set<string>();
    return dto.values.map((value) => {
      const field = fieldOf.get(value.field_id);
      if (!field || hidden.has(value.field_id)) {
        throw new BadRequestException(
          'Answer contains a field that is not part of this evaluation',
        );
      }
      if (seen.has(value.field_id)) {
        throw new BadRequestException('Each field can be answered only once');
      }
      seen.add(value.field_id);

      const optionIds = value.option_ids ?? [];
      const allowed = new Set(field.form_field_options.map((o) => o.id));
      if (optionIds.some((id) => !allowed.has(id))) {
        throw new BadRequestException(
          'Answer contains an option that does not belong to its field',
        );
      }
      if (
        optionIds.length > 0 &&
        !OPTION_FIELD_TYPES.includes(field.field_type)
      ) {
        throw new BadRequestException(
          'Options can only be sent for choice fields',
        );
      }
      return { ...value, option_ids: optionIds };
    });
  }
}
