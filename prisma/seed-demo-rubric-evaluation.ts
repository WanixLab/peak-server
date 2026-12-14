import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { nowLocal } from '../src/common/time.util';
import { resolveDatabaseConfig } from '../src/database/database-url';

/**
 * ตัวอย่างงานประเมินแบบ rubric (เลือกระดับรายเกณฑ์) ในหน้า evaluation/my-evaluations
 *   npm run db:seed:demo-rubric -- <username ผู้ประเมิน>
 *
 * ต้องมีรายวิชา SE491 และทีมจาก db:seed:demo-rounds ก่อน
 * รันซ้ำได้: ถ้าผู้ใช้มีงานตัวอย่างอยู่แล้วจะไม่สร้างซ้ำ ฟอร์มและเกณฑ์ใช้ร่วมกัน
 */
const BY = 'seed-demo-rubric';
const FORM_CODE = 'DEMO-RUBRIC-PROJECT';
const FORM_NAME = '[ตัวอย่าง] แบบประเมินโครงงานด้วย Rubric';
const TITLE = '[ตัวอย่าง] ประเมินโครงงานด้วย Rubric';
const COURSE_CODE = 'SE491';
const TEAM_COUNT = 2;
const OPEN_DAYS = 30;

const LEVELS = ['ต้องปรับปรุง', 'พอใช้', 'ดี', 'ดีเยี่ยม'];
/** คำอธิบายระดับเรียงจากต่ำไปสูงตาม LEVELS — น้ำหนักรวมกันได้ 100 */
const CRITERIA = [
  {
    label: 'การวิเคราะห์ปัญหาและความต้องการ',
    description: 'ความเข้าใจปัญหา ผู้ใช้ และขอบเขตของระบบ',
    weight: 20,
    levels: [
      'ระบุปัญหาไม่ชัดเจน ความต้องการไม่ครบหรือขัดแย้งกัน',
      'ระบุปัญหาได้ แต่ความต้องการบางส่วนยังขาดรายละเอียด',
      'ระบุปัญหาและความต้องการได้ครบ มีที่มาจากผู้ใช้จริง',
      'วิเคราะห์ได้ลึก จัดลำดับความสำคัญ และตรวจสอบย้อนกลับได้ทุกข้อ',
    ],
  },
  {
    label: 'การออกแบบระบบ',
    description: 'สถาปัตยกรรม ฐานข้อมูล และส่วนติดต่อผู้ใช้',
    weight: 25,
    levels: [
      'ไม่มีแบบที่ใช้พัฒนาได้ หรือแบบไม่ตรงกับความต้องการ',
      'มีแบบหลักครบ แต่บางส่วนไม่สอดคล้องกัน',
      'แบบครบถ้วน สอดคล้องกัน และรองรับความต้องการทั้งหมด',
      'แบบมีเหตุผลรองรับ ขยายต่อได้ และเปรียบเทียบทางเลือกไว้ชัดเจน',
    ],
  },
  {
    label: 'คุณภาพของซอฟต์แวร์',
    description: 'ความถูกต้องของการทำงาน การทดสอบ และคุณภาพโค้ด',
    weight: 30,
    levels: [
      'ฟังก์ชันหลักใช้งานไม่ได้ ไม่มีหลักฐานการทดสอบ',
      'ฟังก์ชันหลักใช้งานได้บางส่วน ทดสอบเฉพาะบางกรณี',
      'ฟังก์ชันหลักใช้งานได้ครบ มีผลการทดสอบรองรับ',
      'ทำงานครบและเสถียร ทดสอบครอบคลุมกรณีผิดพลาด โค้ดดูแลต่อได้ง่าย',
    ],
  },
  {
    label: 'การนำเสนอและตอบคำถาม',
    description: 'การเรียบเรียง การสาธิต และการตอบคำถามกรรมการ',
    weight: 15,
    levels: [
      'ลำดับเนื้อหาสับสน ตอบคำถามไม่ได้',
      'สื่อสารพอเข้าใจ ตอบคำถามได้บางข้อ',
      'นำเสนอชัดเจน สาธิตได้ราบรื่น ตอบคำถามตรงประเด็น',
      'นำเสนอน่าสนใจ คุมเวลาได้ดี ตอบคำถามพร้อมเหตุผลและหลักฐาน',
    ],
  },
  {
    label: 'การทำงานเป็นทีม',
    description: 'การแบ่งงาน การติดตามงาน และการมีส่วนร่วม',
    weight: 10,
    levels: [
      'ไม่มีการแบ่งงานที่ชัดเจน งานตกอยู่กับบางคน',
      'แบ่งงานแล้ว แต่การติดตามงานไม่ต่อเนื่อง',
      'แบ่งงานเหมาะสม ติดตามงานสม่ำเสมอ ทุกคนมีส่วนร่วม',
      'ทำงานร่วมกันได้ดีมาก ช่วยแก้ปัญหา และปรับปรุงวิธีทำงานต่อเนื่อง',
    ],
  },
];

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

function must<T>(label: string, row: T | null): T {
  if (!row) throw new Error(`Not found: ${label}`);
  return row;
}

async function main() {
  if (process.env.NODE_ENV === 'production')
    throw new Error('Refusing to seed demo data in production');
  const username = process.argv[2];
  if (!username)
    throw new Error('Usage: npm run db:seed:demo-rubric -- <username>');

  await prisma.$transaction(
    async (tx) => {
      const statusId = async (code: string) =>
        must(
          `status ${code}`,
          await tx.statuses.findFirst({ where: { code, is_active: true } }),
        ).id;
      const active = await statusId('ACTIVE');
      const published = await statusId('PUBLISHED');
      const pending = await statusId('PENDING');
      const evaluator = must(
        `user ${username}`,
        await tx.user.findFirst({ where: { username, is_active: true } }),
      );
      const course = must(
        `course ${COURSE_CODE}`,
        await tx.courses.findFirst({
          where: { course_code: COURSE_CODE, is_active: true },
        }),
      );
      const teams = await tx.groups.findMany({
        where: {
          is_active: true,
          group_members: { some: { course_id: course.id, is_active: true } },
        },
        orderBy: { name: 'asc' },
        take: TEAM_COUNT,
      });
      if (!teams.length) throw new Error(`No teams in ${COURSE_CODE}`);

      const existing = await tx.evaluation_assignments.findFirst({
        where: {
          title: TITLE,
          created_by: BY,
          is_active: true,
          assignment_evaluators: {
            some: { user_id: evaluator.id, is_active: true },
          },
        },
      });
      if (existing) {
        console.log(`มีงานตัวอย่างของ ${username} อยู่แล้ว id=${existing.id}`);
        return;
      }

      const now = nowLocal();
      const form =
        (await tx.forms.findFirst({
          where: { code: FORM_CODE, is_active: true },
        })) ??
        (await tx.forms.create({
          data: {
            code: FORM_CODE,
            name: FORM_NAME,
            description: 'ข้อมูลตัวอย่าง: ให้คะแนนโดยเลือกระดับของแต่ละเกณฑ์',
            status_id: published,
            department_id: course.department_id,
            is_private: false,
            created_by: BY,
          },
        }));
      const versionInclude = {
        rubrics: {
          where: { is_active: true },
          include: { rubric_criteria: { where: { is_active: true } } },
        },
      };
      const version =
        (await tx.form_versions.findFirst({
          where: { form_id: form.id, is_active: true },
          include: versionInclude,
        })) ??
        (await tx.form_versions.create({
          data: {
            form_id: form.id,
            version_no: 1,
            name: FORM_NAME,
            status_id: published,
            published_at: now,
            created_by: BY,
            form_sections: {
              create: {
                label: 'ข้อเสนอแนะ',
                description: 'ความเห็นประกอบการให้คะแนน',
                created_by: BY,
                form_fields: {
                  create: [
                    { code: 'strengths', label: 'จุดเด่นของโครงงาน' },
                    { code: 'improvements', label: 'สิ่งที่ควรปรับปรุง' },
                  ].map(({ code, label }, i) => ({
                    field_code: code,
                    field_type: 'textarea',
                    label,
                    sort_order: i + 1,
                    created_by: BY,
                  })),
                },
              },
            },
            rubrics: {
              create: {
                name: 'เกณฑ์ประเมินโครงงาน 4 ระดับ',
                status_id: active,
                formula_type: 'weighted_sum',
                scoring_mode: 'LEVEL',
                pass_threshold: 60,
                created_by: BY,
                rubric_criteria: {
                  create: CRITERIA.map(({ levels, ...criterion }, i) => ({
                    ...criterion,
                    sort_order: i + 1,
                    created_by: BY,
                    rubric_levels: {
                      create: levels.map((description, n) => ({
                        level_no: n + 1,
                        score: n + 1,
                        label: LEVELS[n],
                        description,
                        sort_order: n + 1,
                        created_by: BY,
                      })),
                    },
                  })),
                },
              },
            },
          },
          include: versionInclude,
        }));

      const assignment = await tx.evaluation_assignments.create({
        data: {
          title: TITLE,
          description: 'ข้อมูลตัวอย่างสำหรับทดลองให้คะแนนแบบ rubric',
          evaluation_type: 'committee',
          status_id: active,
          form_version_id: version.id,
          course_id: course.id,
          start_at: now,
          due_at: new Date(now.getTime() + OPEN_DAYS * 86_400_000),
          can_resubmit: true,
          max_attempts: 3,
          created_by: BY,
        },
      });
      const assigned = await tx.assignment_evaluators.create({
        data: {
          assignment_id: assignment.id,
          user_id: evaluator.id,
          created_by: BY,
          assignment_evaluator_criteria: {
            create: version.rubrics[0].rubric_criteria.map((c) => ({
              rubric_criteria_id: c.id,
              created_by: BY,
            })),
          },
        },
      });
      for (const team of teams) {
        const target = await tx.assignment_targets.create({
          data: {
            assignment_id: assignment.id,
            target_type: 'group',
            group_id: team.id,
            created_by: BY,
          },
        });
        const match = await tx.assignment_matches.create({
          data: {
            assignment_id: assignment.id,
            assignment_evaluator_id: assigned.id,
            assignment_target_id: target.id,
            created_by: BY,
          },
        });
        const task = await tx.evaluation_tasks.create({
          data: {
            assignment_match_id: match.id,
            status_id: pending,
            created_by: BY,
          },
        });
        console.log(`${team.name}: task ${task.id}`);
      }
      console.log(`สร้าง "${TITLE}" ให้ ${username} แล้ว id=${assignment.id}`);
    },
    { timeout: 60_000 },
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
