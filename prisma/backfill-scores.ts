import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { nowLocal } from '../src/common/time.util';
import { resolveDatabaseConfig } from '../src/database/database-url';
import { EvaluationScoringService } from '../src/modules/evaluation/evaluation/scoring/evaluation-scoring.service';

/**
 * ย้อนคิดคะแนนให้คำตอบที่ส่งไปแล้ว (เช่น ส่งก่อนมีการคิดคะแนนตอน submit)
 *  1) คำตอบที่ส่งแล้วทุกชุด -> evaluation_response_scores + คะแนนรวมใน evaluation_responses
 *  2) ทุกเป้าหมายที่มีคำตอบ -> evaluation_results + evaluation_result_details
 * รันซ้ำได้ — แทนค่าเดิมทุกครั้ง
 *
 *   npm run db:backfill-scores            # เขียนจริง
 *   npm run db:backfill-scores -- --dry   # คำนวณใน transaction แล้ว rollback
 */
const DRY_RUN = process.argv.includes('--dry');
const ACTOR = { username: 'system-backfill', now: nowLocal() };

const { url: connectionString, schema } = resolveDatabaseConfig();
const prisma = new PrismaClient({
  adapter: new PrismaPg(
    {
      connectionString,
      ...(schema ? { options: `-c search_path="${schema}",public` } : {}),
    },
    schema ? { schema } : undefined,
  ),
});
const scoring = new EvaluationScoringService();

class Rollback extends Error {}

async function main() {
  const responses = await prisma.evaluation_responses.findMany({
    where: {
      is_active: true,
      submitted_at: { not: null },
      evaluation_tasks: {
        is_active: true,
        assignment_matches: { is_active: true },
      },
    },
    orderBy: { submitted_at: 'asc' },
    select: {
      id: true,
      evaluation_task_id: true,
      evaluation_tasks: {
        select: {
          assignment_matches: {
            select: { assignment_id: true, assignment_target_id: true },
          },
        },
      },
    },
  });

  const targets = new Map<string, { assignmentId: string; targetId: string }>();
  for (const r of responses) {
    const m = r.evaluation_tasks.assignment_matches;
    targets.set(`${m.assignment_id}:${m.assignment_target_id}`, {
      assignmentId: m.assignment_id,
      targetId: m.assignment_target_id,
    });
  }

  console.log(
    `${DRY_RUN ? '[dry run] ' : ''}คำตอบที่ส่งแล้ว ${responses.length} ชุด · เป้าหมาย ${targets.size} ราย`,
  );

  try {
    await prisma.$transaction(
      async (tx) => {
        for (const r of responses) {
          await scoring.scoreResponse(tx, r.evaluation_task_id, r.id, ACTOR);
        }
        for (const { assignmentId, targetId } of targets.values()) {
          await scoring.recalculateResult(tx, assignmentId, targetId, ACTOR);
        }
        if (DRY_RUN) throw new Rollback();
      },
      { maxWait: 20_000, timeout: 300_000 },
    );
  } catch (error) {
    if (!(error instanceof Rollback)) throw error;
    console.log('[dry run] rollback แล้ว ไม่มีการบันทึก');
    return;
  }

  const [scores, results] = await Promise.all([
    prisma.evaluation_response_scores.count({ where: { is_active: true } }),
    prisma.evaluation_results.count({ where: { is_active: true } }),
  ]);
  console.log(
    `เสร็จแล้ว — evaluation_response_scores ${scores} แถว · evaluation_results ${results} แถว`,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
