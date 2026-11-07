import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  CriterionScore,
  isPassed,
  round2,
  totalOf,
  weightedScoreOf,
} from './score-formula';
import { ConditionAnswer, inactiveFieldIds } from './field-conditions';

type Tx = Prisma.TransactionClient;
type Decimal = Prisma.Decimal;
const Decimal = Prisma.Decimal;

/** ใครทำ / เมื่อไหร่ — ใช้กับ created_by / updated_by */
export interface ScoringActor {
  username: string;
  now: Date;
}

const criterionSelect = {
  id: true,
  field_id: true,
  weight: true,
  rubrics: {
    select: {
      id: true,
      form_version_id: true,
      formula_type: true,
      scoring_mode: true,
      pass_threshold: true,
    },
  },
  rubric_levels: {
    where: { is_active: true },
    select: { id: true, score: true },
  },
  form_fields: {
    select: {
      form_section_id: true,
      form_field_scoring: { select: { max_score: true, is_active: true } },
    },
  },
} satisfies Prisma.rubric_criteriaSelect;

type CriterionRow = Prisma.rubric_criteriaGetPayload<{
  select: typeof criterionSelect;
}>;

const valueSelect = {
  field_id: true,
  value_text: true,
  value_number: true,
  value_boolean: true,
  form_field_options: { select: { score: true, value: true } },
  evaluation_response_options: {
    where: { is_active: true },
    select: { form_field_options: { select: { score: true, value: true } } },
  },
  // ตัวเลือกทั้งหมดของช่อง — ใช้หาคะแนนเมื่อ client ส่งคำตอบมาเป็นค่า ไม่ใช่ตัวเลือก
  // (ใช่/ไม่ใช่ ส่งเป็น value_boolean, มาตรวัดส่งเป็น value_text = value ของตัวเลือก)
  form_fields: {
    select: {
      field_type: true,
      form_field_options: {
        where: { is_active: true },
        orderBy: { sort_order: 'asc' },
        select: { value: true, score: true },
      },
    },
  },
} satisfies Prisma.evaluation_response_valuesSelect;

type ValueRow = Prisma.evaluation_response_valuesGetPayload<{
  select: typeof valueSelect;
}>;

const NUMERIC_TEXT = /^-?\d+(\.\d+)?$/;

/** ระดับที่ผู้ประเมินเลือกให้เกณฑ์แบบ LEVEL */
export interface LevelScoreInput {
  rubric_criteria_id: string;
  rubric_level_id: string;
}

export interface ScoreResponseOptions {
  /** ไม่ส่ง = ใช้ระดับที่บันทึกไว้กับคำตอบนี้ครั้งก่อน */
  levelScores?: LevelScoreInput[];
  /** ส่งการประเมิน = ทุกเกณฑ์แบบ LEVEL ต้องเลือกระดับแล้ว */
  requireAllLevels?: boolean;
}

/**
 * คิดคะแนนการประเมิน
 *  1) scoreResponse  — คะแนนราย criteria ของผู้ประเมิน 1 คน -> evaluation_response_scores
 *                      + คะแนนรวมใน evaluation_responses
 *  2) recalculateResult — รวมคะแนนจากผู้ประเมินทุกคนของเป้าหมาย 1 ราย
 *                      -> evaluation_results + evaluation_result_details
 * ทุกเมธอดรับ transaction client เพื่อให้เขียนพร้อมกับการส่งคำตอบ
 */
@Injectable()
export class EvaluationScoringService {
  /**
   * คะแนนของคำตอบ 1 ชุด — คิดเฉพาะ criteria ที่ผู้ประเมินคนนี้ได้รับ
   * (assignment_evaluator_criteria) ตาม scoring_mode ของ rubric
   *  - FIELD: คะแนนจากคำตอบของ field ที่ผูกไว้ ไม่เกินคะแนนเต็มของ field
   *  - LEVEL: คะแนนของระดับที่ผู้ประเมินเลือก
   *  - ข้อที่ไม่ได้ตอบ / ไม่ได้เลือกระดับ นับเป็น 0 คะแนนเต็มจึงเท่ากันทุกคน
   *  - FIELD ที่ช่องถูกซ่อน / ปิดการกรอกด้วยเงื่อนไขของฟอร์ม ไม่นับทั้งคะแนนและคะแนนเต็ม
   */
  async scoreResponse(
    tx: Tx,
    taskId: string,
    responseId: string,
    actor: ScoringActor,
    options: ScoreResponseOptions = {},
  ): Promise<void> {
    const assigned = await this.criteriaOfTask(tx, taskId);
    // คะแนนรวมใช้สูตรของเกณฑ์เดียว — ตัดหัวข้อของเกณฑ์อื่นที่ปนมา
    const mainRubric = this.mainRubricId(assigned);
    const criteria = assigned.filter((c) => c.rubrics.id === mainRubric);
    const values = await tx.evaluation_response_values.findMany({
      where: { evaluation_response_id: responseId, is_active: true },
      select: valueSelect,
    });
    const valueOf = new Map(values.map((v) => [v.field_id, v]));
    const levelOf = await this.levelPicksOf(tx, responseId, criteria, options);
    const inactive = criteria[0]
      ? await this.inactiveFieldsOf(
          tx,
          criteria[0].rubrics.form_version_id,
          values,
        )
      : new Set<string>();

    const scores = criteria.flatMap((criterion) => {
      const max = this.maxScoreOf(criterion);
      if (max == null) return [];
      let raw: Decimal;
      let levelId: string | null = null;
      if (criterion.rubrics.scoring_mode === 'LEVEL') {
        const level = levelOf.get(criterion.id);
        raw = level?.score ?? new Decimal(0);
        levelId = level?.id ?? null;
      } else {
        if (!criterion.field_id || inactive.has(criterion.field_id)) {
          return [];
        }
        const value = valueOf.get(criterion.field_id);
        // checkbox รวมคะแนนหลายตัวเลือก -> ไม่ให้เกินคะแนนเต็ม ร้อยละจึงไม่เกิน 100
        raw = Decimal.min(
          (value && this.rawScoreOf(value)) ?? new Decimal(0),
          max,
        );
      }
      const item = { raw, max, weight: criterion.weight };
      return [{ criterion, item, levelId }];
    });

    await tx.evaluation_response_scores.updateMany({
      where: { evaluation_response_id: responseId, is_active: true },
      data: {
        is_active: false,
        updated_by: actor.username,
        updated_at: actor.now,
      },
    });
    if (scores.length) {
      await tx.evaluation_response_scores.createMany({
        data: scores.map(({ criterion, item, levelId }) => ({
          evaluation_response_id: responseId,
          field_id: criterion.field_id,
          rubric_criteria_id: criterion.id,
          rubric_level_id: levelId,
          raw_score: round2(item.raw),
          max_score: round2(item.max),
          weight: item.weight,
          weighted_score: round2(weightedScoreOf(item)),
          created_by: actor.username,
          created_at: actor.now,
        })),
      });
    }

    const rubric = criteria[0]?.rubrics;
    const total = rubric
      ? totalOf(
          rubric.formula_type,
          scores.map((s) => s.item),
        )
      : null;
    await tx.evaluation_responses.update({
      where: { id: responseId },
      data: {
        total_score: total && round2(total.total),
        max_score: total && round2(total.max),
        score_percent: total && round2(total.percent),
        is_passed: total && isPassed(total.percent, rubric.pass_threshold),
        updated_by: actor.username,
        updated_at: actor.now,
      },
      select: { id: true },
    });
  }

  /**
   * ผลสรุปของเป้าหมาย 1 ราย ในงานประเมิน 1 งาน จากคำตอบที่ส่งแล้วของผู้ประเมินทุกคน
   *  - แต่ละ criteria = ค่าเฉลี่ยของผู้ประเมินที่ให้คะแนนข้อนั้น (รองรับการแบ่งหัวข้อ)
   *  - คะแนนรวม = เอาค่าเฉลี่ยราย criteria ไปรวมตาม formula_type ของ rubric
   */
  async recalculateResult(
    tx: Tx,
    assignmentId: string,
    assignmentTargetId: string,
    actor: ScoringActor,
  ): Promise<void> {
    // ล็อกเป้าหมายไว้ กันผู้ประเมิน 2 คนส่งพร้อมกันแล้วสร้างผลสรุปซ้อนกัน
    await tx.$queryRaw`
      SELECT id FROM assignment_targets WHERE id = ${assignmentTargetId}::uuid FOR UPDATE`;

    const responses = await tx.evaluation_responses.findMany({
      where: {
        is_active: true,
        submitted_at: { not: null },
        evaluation_tasks: {
          is_active: true,
          assignment_matches: {
            is_active: true,
            assignment_id: assignmentId,
            assignment_target_id: assignmentTargetId,
            assignment_evaluators: { is_active: true },
          },
        },
      },
      orderBy: { attempt_no: 'desc' },
      select: {
        evaluation_task_id: true,
        evaluation_tasks: {
          select: {
            assignment_matches: {
              select: {
                assignment_evaluators: {
                  select: {
                    assignment_evaluator_criteria: {
                      where: { is_active: true },
                      select: { rubric_criteria_id: true },
                    },
                  },
                },
              },
            },
          },
        },
        evaluation_response_scores: {
          where: { is_active: true },
          select: {
            rubric_criteria_id: true,
            raw_score: true,
            max_score: true,
            weight: true,
          },
        },
      },
    });
    // งานละ 1 คำตอบ (attempt ล่าสุดที่ส่งแล้ว)
    const latest = [
      ...new Map(
        responses.map((r) => [r.evaluation_task_id, r] as const).reverse(),
      ).values(),
    ];

    // ไม่มีคำตอบที่ส่งแล้วเหลืออยู่ (เช่น ผู้ประเมินถูกนำออกหมด) -> ปิดผลสรุปเดิม
    if (!latest.length) {
      await this.deactivateResults(
        tx,
        { assignmentId, assignmentTargetId },
        actor,
      );
      return;
    }

    // นับเฉพาะหัวข้อที่ผู้ประเมินยังได้รับอยู่ตอนนี้ — คะแนนของหัวข้อที่ถูกย้ายออก
    // หรือของเกณฑ์เดิมก่อนเปลี่ยนเกณฑ์ ไม่ถูกนำมารวม
    const fallback = await this.defaultCriteriaIds(tx, assignmentId);
    const byCriterion = new Map<string, CriterionScore[]>();
    for (const response of latest) {
      const own =
        response.evaluation_tasks.assignment_matches.assignment_evaluators.assignment_evaluator_criteria.map(
          (c) => c.rubric_criteria_id,
        );
      const allowed = own.length ? new Set(own) : fallback;
      for (const score of response.evaluation_response_scores) {
        if (!score.rubric_criteria_id) continue;
        if (!allowed.has(score.rubric_criteria_id)) continue;
        const list = byCriterion.get(score.rubric_criteria_id) ?? [];
        list.push({
          raw: score.raw_score,
          max: score.max_score,
          weight: score.weight ?? new Decimal(0),
        });
        byCriterion.set(score.rubric_criteria_id, list);
      }
    }

    const found = await tx.rubric_criteria.findMany({
      where: { id: { in: [...byCriterion.keys()] } },
      orderBy: { sort_order: 'asc' },
      select: criterionSelect,
    });
    // งานประเมิน 1 งานใช้เกณฑ์เดียว — สูตร / เกณฑ์ผ่านต้องมาจากเกณฑ์เดียวกับหัวข้อทั้งหมด
    const rubricId = this.mainRubricId(found);
    const criteria = found.filter((c) => c.rubrics.id === rubricId);
    const details = criteria.map((criterion) => {
      const list = byCriterion.get(criterion.id)!;
      const item: CriterionScore = {
        raw: this.average(list.map((s) => s.raw)),
        max: this.average(list.map((s) => s.max)),
        weight: list[0].weight,
      };
      return { criterion, item };
    });

    const rubric = criteria[0]?.rubrics;
    const total = rubric
      ? totalOf(
          rubric.formula_type,
          details.map((d) => d.item),
        )
      : null;
    const summary = {
      final_score: total && round2(total.total),
      max_score: total && round2(total.max),
      score_percent: total && round2(total.percent),
      is_passed: total && isPassed(total.percent, rubric.pass_threshold),
      evaluator_count: latest.length,
      calculated_at: actor.now,
    };

    const existing = await tx.evaluation_results.findFirst({
      where: {
        assignment_id: assignmentId,
        assignment_target_id: assignmentTargetId,
        is_active: true,
      },
      select: { id: true },
    });
    const result = existing
      ? await tx.evaluation_results.update({
          where: { id: existing.id },
          data: {
            ...summary,
            updated_by: actor.username,
            updated_at: actor.now,
          },
          select: { id: true },
        })
      : await tx.evaluation_results.create({
          data: {
            assignment_id: assignmentId,
            assignment_target_id: assignmentTargetId,
            ...summary,
            created_by: actor.username,
            created_at: actor.now,
          },
          select: { id: true },
        });

    await tx.evaluation_result_details.updateMany({
      where: { evaluation_result_id: result.id, is_active: true },
      data: {
        is_active: false,
        updated_by: actor.username,
        updated_at: actor.now,
      },
    });
    if (details.length) {
      await tx.evaluation_result_details.createMany({
        data: details.map(({ criterion, item }) => ({
          evaluation_result_id: result.id,
          form_section_id: criterion.form_fields?.form_section_id ?? null,
          field_id: criterion.field_id,
          rubric_criteria_id: criterion.id,
          score: round2(item.raw),
          max_score: round2(item.max),
          weight: item.weight,
          weighted_score: round2(weightedScoreOf(item)),
          created_by: actor.username,
          created_at: actor.now,
        })),
      });
    }
  }

  /**
   * สรุปผลใหม่ทั้งงานประเมิน — เรียกหลังแก้การมอบหมาย (เปลี่ยนผู้ประเมิน /
   * ผู้ถูกประเมิน / หัวข้อ / เกณฑ์) เพราะผลเดิมคิดจากชุดข้อมูลก่อนแก้
   *  - เป้าหมายที่ถูกนำออก -> ปิดผลสรุป
   *  - เป้าหมายที่ยังอยู่ -> คิดใหม่จากคำตอบที่ส่งแล้ว
   */
  async recalculateAssignment(
    tx: Tx,
    assignmentId: string,
    actor: ScoringActor,
  ): Promise<void> {
    const targets = await tx.assignment_targets.findMany({
      where: { assignment_id: assignmentId, is_active: true },
      select: { id: true },
    });
    await this.deactivateResults(
      tx,
      {
        assignmentId,
        excludeTargetIds: targets.map((t) => t.id),
      },
      actor,
    );
    for (const target of targets) {
      await this.recalculateResult(tx, assignmentId, target.id, actor);
    }
  }

  /** ปิดผลสรุป (และรายละเอียด) ของงานประเมิน — ทั้งงาน หรือเฉพาะบางเป้าหมาย */
  async deactivateResults(
    tx: Tx,
    scope: {
      assignmentId: string;
      assignmentTargetId?: string;
      excludeTargetIds?: string[];
    },
    actor: ScoringActor,
  ): Promise<void> {
    const where: Prisma.evaluation_resultsWhereInput = {
      assignment_id: scope.assignmentId,
      is_active: true,
      ...(scope.assignmentTargetId
        ? { assignment_target_id: scope.assignmentTargetId }
        : {}),
      ...(scope.excludeTargetIds
        ? { assignment_target_id: { notIn: scope.excludeTargetIds } }
        : {}),
    };
    const off = {
      is_active: false,
      updated_by: actor.username,
      updated_at: actor.now,
    };
    await tx.evaluation_result_details.updateMany({
      where: { is_active: true, evaluation_results: where },
      data: off,
    });
    await tx.evaluation_results.updateMany({ where, data: off });
  }

  // ==========================================================================
  // helpers
  // ==========================================================================

  /** เกณฑ์ที่หัวข้อส่วนใหญ่สังกัด (ปกติมีเกณฑ์เดียว — กันข้อมูลเก่าที่ปนกัน) */
  private mainRubricId(criteria: CriterionRow[]): string | undefined {
    const count = new Map<string, number>();
    for (const c of criteria) {
      count.set(c.rubrics.id, (count.get(c.rubrics.id) ?? 0) + 1);
    }
    return [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  }

  /** หัวข้อของเกณฑ์แรกบน form version — ใช้เมื่อผู้ประเมินไม่ได้ถูกแบ่งหัวข้อ */
  private async defaultCriteriaIds(
    tx: Tx,
    assignmentId: string,
  ): Promise<Set<string>> {
    const assignment = await tx.evaluation_assignments.findUniqueOrThrow({
      where: { id: assignmentId },
      select: { form_version_id: true },
    });
    const rubric = await tx.rubrics.findFirst({
      where: { form_version_id: assignment.form_version_id, is_active: true },
      orderBy: { created_at: 'asc' },
      select: {
        rubric_criteria: { where: { is_active: true }, select: { id: true } },
      },
    });
    return new Set(rubric?.rubric_criteria.map((c) => c.id) ?? []);
  }

  /**
   * criteria ที่ผู้ประเมินของงานนี้ต้องให้คะแนน — ถ้าไม่ได้แบ่งหัวข้อไว้
   * ใช้ทุก criteria ของ rubric แรกบน form version ของงานประเมิน
   */
  private async criteriaOfTask(
    tx: Tx,
    taskId: string,
  ): Promise<CriterionRow[]> {
    const task = await tx.evaluation_tasks.findUniqueOrThrow({
      where: { id: taskId },
      select: {
        assignment_matches: {
          select: {
            evaluation_assignments: { select: { form_version_id: true } },
            assignment_evaluators: {
              select: {
                assignment_evaluator_criteria: {
                  where: {
                    is_active: true,
                    rubric_criteria: {
                      is_active: true,
                      rubrics: { is_active: true },
                    },
                  },
                  orderBy: { rubric_criteria: { sort_order: 'asc' } },
                  select: { rubric_criteria: { select: criterionSelect } },
                },
              },
            },
          },
        },
      },
    });
    const match = task.assignment_matches;
    const own = match.assignment_evaluators.assignment_evaluator_criteria.map(
      (c) => c.rubric_criteria,
    );
    if (own.length) return own;

    const rubric = await tx.rubrics.findFirst({
      where: {
        form_version_id: match.evaluation_assignments.form_version_id,
        is_active: true,
      },
      orderBy: { created_at: 'asc' },
      select: {
        rubric_criteria: {
          where: { is_active: true },
          orderBy: { sort_order: 'asc' },
          select: criterionSelect,
        },
      },
    });
    return rubric?.rubric_criteria ?? [];
  }

  /**
   * ระดับที่เลือกของแต่ละเกณฑ์แบบ LEVEL (criteria id -> level)
   * ตรวจว่าเกณฑ์อยู่ในชุดของผู้ประเมินคนนี้ และระดับเป็นของเกณฑ์นั้น
   */
  private async levelPicksOf(
    tx: Tx,
    responseId: string,
    criteria: CriterionRow[],
    options: ScoreResponseOptions,
  ): Promise<Map<string, { id: string; score: Decimal }>> {
    const levelCriteria = new Map(
      criteria
        .filter((c) => c.rubrics.scoring_mode === 'LEVEL')
        .map((c) => [c.id, c]),
    );
    const picks =
      options.levelScores ??
      (
        await tx.evaluation_response_scores.findMany({
          where: {
            evaluation_response_id: responseId,
            is_active: true,
            rubric_level_id: { not: null },
          },
          select: { rubric_criteria_id: true, rubric_level_id: true },
        })
      ).flatMap((s) =>
        s.rubric_criteria_id && s.rubric_level_id
          ? [
              {
                rubric_criteria_id: s.rubric_criteria_id,
                rubric_level_id: s.rubric_level_id,
              },
            ]
          : [],
      );

    const levelOf = new Map<string, { id: string; score: Decimal }>();
    for (const pick of picks) {
      const criterion = levelCriteria.get(pick.rubric_criteria_id);
      const level = criterion?.rubric_levels.find(
        (l) => l.id === pick.rubric_level_id,
      );
      if (!criterion || !level) {
        throw new BadRequestException(
          'Level score contains a criterion or level that is not part of this evaluation',
        );
      }
      if (levelOf.has(criterion.id)) {
        throw new BadRequestException(
          'Each criterion can have only one selected level',
        );
      }
      levelOf.set(criterion.id, level);
    }
    if (options.requireAllLevels && levelOf.size < levelCriteria.size) {
      throw new BadRequestException(
        'Select a level for every rubric criterion before submitting',
      );
    }
    return levelOf;
  }

  /** คะแนนดิบจากคำตอบ (ดู answerScoreOf) ไม่ต่ำกว่า 0 */
  private rawScoreOf(value: ValueRow): Decimal | null {
    const raw = this.answerScoreOf(value);
    // ค่าติดลบ (เช่น ยิง API ตรง) นับเป็น 0 — ส่วนที่เกินคะแนนเต็มตัดที่ scoreResponse
    return raw && Decimal.max(raw, 0);
  }

  /**
   * คะแนนจากคำตอบ ตามลำดับ:
   *  1) ตัวเลือกที่เลือก (radio / dropdown / checkbox) -> ผลรวม score
   *  2) ใช่ / ไม่ใช่ -> score ของตัวเลือกแรก (ใช่) หรือตัวเลือกที่สอง (ไม่ใช่)
   *  3) ช่องแบบตัวเลือกที่ส่งค่ามาเป็นข้อความ (rating / likert / emoji) -> score ของตัวเลือกที่ value ตรงกัน
   *  4) ตัวเลข (number) / ข้อความที่เป็นตัวเลข (star_rating / linear_scale)
   */
  private answerScoreOf(value: ValueRow): Decimal | null {
    const optionScores = value.evaluation_response_options
      .map((o) => o.form_field_options.score)
      .filter((s): s is Decimal => s != null);
    if (optionScores.length) {
      return optionScores.reduce((acc, s) => acc.plus(s), new Decimal(0));
    }
    if (value.form_field_options?.score != null) {
      return value.form_field_options.score;
    }

    const options = value.form_fields.form_field_options;
    if (value.value_boolean != null && options.length) {
      const picked = options[value.value_boolean ? 0 : 1];
      return picked?.score ?? null;
    }
    const text = value.value_text?.trim();
    if (text && options.length) {
      const picked = options.find((o) => (o.value ?? '').trim() === text);
      if (picked) return picked.score;
    }

    if (value.value_number != null) return value.value_number;
    if (text && NUMERIC_TEXT.test(text)) return new Decimal(text);
    return null;
  }

  /** คะแนนเต็ม: FIELD = max_score ของ field ที่ผูกไว้, LEVEL = score สูงสุดของระดับในเกณฑ์ */
  private maxScoreOf(criterion: CriterionRow): Decimal | null {
    if (criterion.rubrics.scoring_mode === 'LEVEL') {
      const levels = criterion.rubric_levels.map((l) => l.score);
      return levels.length ? Decimal.max(...levels) : null;
    }
    const scoring = criterion.form_fields?.form_field_scoring;
    return scoring?.is_active && scoring.max_score != null
      ? scoring.max_score
      : null;
  }

  private average(values: Decimal[]): Decimal {
    return values
      .reduce((acc, v) => acc.plus(v), new Decimal(0))
      .div(values.length);
  }

  /** ช่องที่ถูกซ่อน / ปิดการกรอก ตามเงื่อนไขของฟอร์มกับคำตอบชุดนี้ */
  private async inactiveFieldsOf(
    tx: Tx,
    formVersionId: string,
    values: ValueRow[],
  ): Promise<Set<string>> {
    const inForm = {
      is_active: true,
      form_sections: { form_version_id: formVersionId, is_active: true },
    };
    const [fields, rules] = await Promise.all([
      tx.form_fields.findMany({
        where: inForm,
        select: { id: true, field_type: true, is_read_only: true },
      }),
      tx.form_field_conditions.findMany({
        where: {
          is_active: true,
          form_fields_form_field_conditions_target_field_idToform_fields:
            inForm,
        },
        orderBy: { sort_order: 'asc' },
        select: {
          source_field_id: true,
          target_field_id: true,
          operator: true,
          compare_value: true,
          action_type: true,
        },
      }),
    ]);
    const readOnly = fields.some((f) => f.is_read_only);
    if (!rules.length && !readOnly) return new Set();
    const typeOf = new Map(fields.map((f) => [f.id, f.field_type]));
    const answers = new Map<string, ConditionAnswer>(
      values.map((v) => [v.field_id, this.answerOf(v, typeOf.get(v.field_id))]),
    );
    return inactiveFieldIds(fields, rules, answers);
  }

  /** คำตอบในรูปแบบเดียวกับที่ client ใช้เทียบเงื่อนไข (ตัวเลือก = value ของตัวเลือก) */
  private answerOf(value: ValueRow, fieldType?: string): ConditionAnswer {
    const picked = value.evaluation_response_options.length
      ? value.evaluation_response_options.map(
          (o) => o.form_field_options.value ?? '',
        )
      : value.form_field_options
        ? [value.form_field_options.value ?? '']
        : null;
    if (picked) return fieldType === 'checkbox' ? picked : picked[0];
    if (value.value_boolean != null) return value.value_boolean;
    if (value.value_number != null) return Number(value.value_number);
    return value.value_text ?? undefined;
  }
}
