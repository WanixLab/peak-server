// ประเมินวงรอบ ปีการศึกษา 2569 — ซีรีส์ 4 วงรอบ + คะแนน/ความคิดเห็นของอาจารย์ 3 คน ทุกทีมทุกวงรอบ
//
// ต้องรัน `npm run db:seed:demo-rounds` ก่อน และ server ต้องรันอยู่ (ใช้ API จริงในการสร้างงานและส่งคะแนน
// เพื่อให้ระบบคิดคะแนนเอง) จากนั้นปรับวันที่ให้เป็นอดีตตามปฏิทินวงรอบด้วย SQL
//
//   node prisma/demo/seed-demo-rounds-scores.mjs            (API_URL ค่าเริ่มต้น http://localhost:5000/api)
//
// รันซ้ำไม่ได้ถ้ามีซีรีส์ SE491-2569 อยู่แล้ว (ลบซีรีส์/งานเดิมในหน้าเว็บก่อน)
import 'dotenv/config';
import pg from 'pg';

const B = process.env.API_URL ?? 'http://localhost:5000/api';
const PW = 'P@ssw0rd!';
const COORDINATOR = 'se.coordinator';
const TEACHERS = ['se.teacher1', 'se.teacher2', 'se.teacher3'];
/** หัวข้อที่อาจารย์แต่ละคนรับผิดชอบ (ลำดับ section 1-8) ไม่ซ้ำกัน */
const SPLIT = { 'se.teacher1': [1, 2, 3], 'se.teacher2': [4, 5], 'se.teacher3': [6, 7, 8] };
const FORM_NAME = 'แบบประเมินวงรอบ';
const COURSE_CODE = 'SE491';
const SERIES_CODE = 'SE491-2569';
/** ปฏิทินวงรอบ ปีการศึกษา 2569 (เวลาไทย) */
const ROUNDS = [
  { no: 1, start: '2026-06-15T09:00', due: '2026-07-31T23:59' },
  { no: 2, start: '2026-08-01T09:00', due: '2026-09-15T23:59' },
  { no: 3, start: '2026-09-16T09:00', due: '2026-10-15T23:59' },
  { no: 4, start: '2026-10-16T09:00', due: '2026-11-10T23:59' },
];
const thaiToIso = (local) => new Date(`${local}:00+07:00`).toISOString();

// ---------------------------------------------------------------------------
// DB (lookups + backdating only)
// ---------------------------------------------------------------------------
const url = new URL(process.env.DATABASE_URL);
const schema = process.env.DB_SCHEMA || url.searchParams.get('schema');
url.searchParams.delete('schema');
const db = new pg.Pool({ connectionString: url.toString(), options: schema ? `-c search_path=${schema}` : undefined });
const q = async (sql, params = []) => (await db.query(sql, params)).rows;

// ---------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------
const tokens = new Map();
async function api(user, method, path, body) {
  if (!tokens.has(user)) {
    const r = await fetch(`${B}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identifier: user, password: PW }) });
    const j = await r.json();
    const t = j.data?.access_token ?? j.data?.accessToken ?? j.data?.token;
    if (!t) throw new Error(`login ${user}: ${j.message}`);
    tokens.set(user, t);
  }
  const r = await fetch(B + path, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens.get(user)}` }, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`${method} ${path} -> ${r.status} ${JSON.stringify(j?.message ?? j)}`);
  return j?.data;
}

// ---------------------------------------------------------------------------
// คะแนน: ทีมเริ่มต่างกัน (ฐานต่ำสุด 1) พัฒนาขึ้น/คงที่/ลดลงได้ในแต่ละรอบ — สุ่มแบบกำหนดผลได้
// ---------------------------------------------------------------------------
let seed = 2569;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const clamp = (v) => Math.min(5, Math.max(1, Math.round(v * 2) / 2));
/** ลักษณะทีม: ระดับเริ่มต้น และแนวโน้มต่อรอบ */
const TEAM_PROFILE = [
  { start: 2.0, trend: 0.7 }, // T1 พัฒนาเร็ว
  { start: 1.5, trend: 0.5 },
  { start: 2.5, trend: 0.4 },
  { start: 1.0, trend: 0.8 }, // T4 เริ่มต่ำมาก แต่ไล่ทัน
  { start: 2.5, trend: 0.5 }, // T5
  { start: 2.0, trend: 0.1 }, // T6 ทรงตัว
  { start: 3.0, trend: 0.4 }, // T7 เก่งตั้งแต่ต้น
  { start: 2.0, trend: -0.1 }, // T8 มีช่วงตก
  { start: 1.5, trend: 0.6 },
];
const SECTION_BIAS = [0.3, 0, 0.2, 0, -0.3, 0.1, -0.4, -0.5]; // เอกสาร/ทดสอบ/ควบคุมเปลี่ยนแปลงมักต่ำกว่า

// ---------------------------------------------------------------------------
// ความคิดเห็นต่อหัวข้อ แยกตามช่วงคะแนน (ต่ำ < 2.5, กลาง < 4, สูง)
// ---------------------------------------------------------------------------
const COMMENTS = {
  1: {
    low: ['ยังไม่มีเป้าหมายของวงรอบที่วัดผลได้ ตัวชี้วัดเขียนกว้างเกินไป เช่น "ทำระบบให้เสร็จ" ควรกำหนดเป็นตัวเลขและวันที่ส่งมอบ', 'เป้าหมายของทีมกับของรายบุคคลยังไม่สอดคล้องกัน ไม่มีการติดตามผลการดำเนินงานเทียบกับเป้า'],
    mid: ['กำหนดเป้าหมายและ KPI ได้ครบแล้ว แต่การรายงานผลยังเป็นภาพรวม ควรแสดงผลรายตัวชี้วัดพร้อมหลักฐาน', 'ตัวชี้วัดส่วนใหญ่วัดได้จริง มีบางตัวที่ยังไม่มีค่าเป้าหมาย ผลการดำเนินงานบรรลุประมาณ 70%'],
    high: ['เป้าหมายชัดเจน วัดผลได้ มี dashboard ติดตาม KPI รายสัปดาห์ และวิเคราะห์สาเหตุเมื่อไม่บรรลุเป้าได้ดีมาก', 'ตั้งเป้าหมายแบบ SMART ครบทุกข้อ ผลการดำเนินงานเกินเป้าในหลายตัวชี้วัด และมีแผนปรับปรุงต่อเนื่อง'],
  },
  2: {
    low: ['แผนงานยังไม่มี WBS และ milestone ที่ชัดเจน งานหลายส่วนล่าช้าโดยไม่มีการปรับแผน', 'ไม่มี Gantt chart หรือ backlog ที่อัปเดต ความก้าวหน้าจริงไม่ตรงกับที่รายงาน'],
    mid: ['มีแผนงานและ milestone ครบ ความก้าวหน้าประมาณ 60-70% ของแผน ควรติดตามความเสี่ยงที่ทำให้ล่าช้าให้ชัดขึ้น', 'แผนเป็นไปได้จริง แต่การประเมินขนาดงานยังคลาดเคลื่อน ทำให้ต้องเลื่อนงานบางส่วนไปวงรอบถัดไป'],
    high: ['แผนงานละเอียด ติดตาม burndown ทุกสัปดาห์ ส่งมอบงานตรงตาม milestone และปรับแผนได้ทันเมื่อมีความเสี่ยง', 'การวางแผนและบริหารความก้าวหน้าเป็นระบบมาก มีการทบทวนแผนหลัง sprint และบันทึกบทเรียนที่ได้'],
  },
  3: {
    low: ['บันทึกการประชุมไม่ครบ ไม่มีการประชุมกับลูกค้าในวงรอบนี้ และพี่โค้ชแจ้งว่าทีมเข้าประชุมไม่สม่ำเสมอ', 'การประชุมภายในทีมไม่มีวาระและข้อสรุป งานที่มอบหมายในที่ประชุมไม่ถูกติดตาม'],
    mid: ['ประชุมทีมสม่ำเสมอและมีบันทึก แต่ action item ยังไม่ระบุผู้รับผิดชอบและกำหนดเสร็จทุกข้อ', 'ประชุมกับลูกค้าได้ตามแผน 2 ครั้ง ควรส่งสรุปการประชุมให้ลูกค้ายืนยันทุกครั้ง'],
    high: ['มีบันทึกการประชุมครบทั้งกับทีม พี่โค้ช และลูกค้า ติดตาม action item ได้ทุกข้อ ลูกค้าพึงพอใจการสื่อสาร', 'การประชุมมีประสิทธิภาพ ใช้เวลาเหมาะสม ตัดสินใจได้ชัดเจน และนำข้อเสนอแนะจากพี่โค้ชไปปรับใช้จริง'],
  },
  4: {
    low: ['เอกสาร SRS ยังขาด non-functional requirement และ use case หลายตัวไม่มีเงื่อนไขก่อน/หลัง', 'ความต้องการบางข้อขัดแย้งกันและยังไม่ได้รับการยืนยันจากลูกค้า ไม่มี requirement ID สำหรับอ้างอิง'],
    mid: ['SRS ครอบคลุมความต้องการหลักแล้ว มี traceability บางส่วน ควรเพิ่มเกณฑ์การยอมรับ (acceptance criteria) ให้ทุกข้อ', 'use case diagram และคำอธิบายครบ แต่ requirement ด้านความปลอดภัยและประสิทธิภาพยังไม่ระบุค่าที่วัดได้'],
    high: ['SRS ครบถ้วนตามมาตรฐาน IEEE 830 มี traceability matrix และลูกค้าลงนามยืนยันแล้ว', 'เอกสารความต้องการชัดเจนมาก มีการจัดลำดับความสำคัญ และควบคุมเวอร์ชันเมื่อความต้องการเปลี่ยน'],
  },
  5: {
    low: ['ยังไม่มีเอกสารการออกแบบสถาปัตยกรรม class diagram ไม่สอดคล้องกับโค้ดที่ทำจริง', 'การออกแบบฐานข้อมูลยังไม่ normalize และไม่มี sequence diagram ของฟังก์ชันหลัก'],
    mid: ['มี architecture diagram และ class diagram ครบ แต่ยังไม่อธิบายเหตุผลการเลือกรูปแบบการออกแบบ', 'การออกแบบใช้ design pattern ได้เหมาะสมบางส่วน ควรทบทวน ER diagram ให้ตรงกับความต้องการล่าสุด'],
    high: ['การออกแบบเป็นไปตามมาตรฐาน มี diagram ครบทุกมุมมอง อธิบาย trade-off ชัดเจน และผ่าน design review', 'โครงสร้างระบบแยกชั้นได้ดี ใช้ design pattern เหมาะสม เอกสารออกแบบอัปเดตตามโค้ดเสมอ'],
  },
  6: {
    low: ['โค้ดยังไม่ทำตาม coding standard ที่ทีมกำหนด ตั้งชื่อตัวแปรไม่สื่อความหมาย และไม่มี code review', 'มีโค้ดซ้ำซ้อนจำนวนมาก ไม่มี README และการ commit ใช้ข้อความไม่สื่อความหมาย'],
    mid: ['ใช้ linter และ coding standard แล้ว มี code review ผ่าน pull request แต่ยังมี warning ค้างอยู่', 'โครงสร้างโค้ดเป็นระเบียบ ควรเพิ่ม unit test ให้ส่วน business logic และลดขนาด function ที่ยาวเกินไป'],
    high: ['โค้ดสะอาด ทำตามมาตรฐานครบ มี code review ทุก PR และ CI ตรวจคุณภาพอัตโนมัติ', 'การเขียนโปรแกรมเป็นมาตรฐานมาก แยก module ชัดเจน เอกสารในโค้ดครบ และแก้ technical debt อย่างต่อเนื่อง'],
  },
  7: {
    low: ['ยังไม่มีแผนการทดสอบและ test case ทดสอบด้วยมือแบบไม่มีบันทึกผล เอกสารหลายฉบับยังไม่ได้ตรวจทาน', 'ไม่มีการรายงาน defect อย่างเป็นระบบ เอกสารมีข้อผิดพลาดด้านรูปแบบและเนื้อหาไม่ตรงกัน'],
    mid: ['มี test plan และ test case สำหรับฟังก์ชันหลัก test coverage ประมาณ 50% ควรเพิ่ม integration test', 'ตรวจทานเอกสารโดย QA แล้ว แต่ยังพบข้อผิดพลาดเล็กน้อย บันทึก defect ใน issue tracker สม่ำเสมอ'],
    high: ['การทดสอบครบทุกระดับ มี automated test ใน CI, test report และติดตาม defect จนปิดครบ', 'ทีม QA ตรวจเอกสารและซอฟต์แวร์อย่างเป็นระบบ มี checklist และ peer review เอกสารทุกฉบับก่อนส่ง'],
  },
  8: {
    low: ['ยังไม่มีการควบคุมการเปลี่ยนแปลง เปลี่ยน requirement โดยไม่บันทึกผลกระทบ และไม่มี component ที่นำกลับมาใช้ใหม่', 'การจัดการเวอร์ชันยังไม่เป็นระบบ ไม่มี branching strategy และไม่มี change request'],
    mid: ['มี change request form และบันทึกการเปลี่ยนแปลงแล้ว แต่ยังไม่วิเคราะห์ผลกระทบต่อแผนงาน', 'เริ่มแยก component ที่ใช้ซ้ำได้ ใช้ Git flow แต่ยังมี merge conflict บ่อยจากการ branch นาน'],
    high: ['ควบคุมการเปลี่ยนแปลงครบวงจร มี CCB อนุมัติ วิเคราะห์ผลกระทบ และติดตามจนปิด', 'สร้าง library กลางที่ทีมนำกลับมาใช้ได้จริง มี versioning และ release note ชัดเจน'],
  },
};
const ROUND_NOTE = {
  up: ['พัฒนาขึ้นชัดเจนจากวงรอบที่แล้ว', 'ปรับปรุงตามข้อเสนอแนะครั้งก่อนได้ดี'],
  same: ['ระดับใกล้เคียงวงรอบที่แล้ว', 'ยังคงมาตรฐานเดิม'],
  down: ['ลดลงจากวงรอบที่แล้ว ควรหาสาเหตุ', 'ผลงานส่วนนี้ตกลง อาจเพราะภาระงานช่วงสอบ'],
};
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
function commentFor(section, score, prev) {
  const band = score < 2.5 ? 'low' : score < 4 ? 'mid' : 'high';
  const base = pick(COMMENTS[section][band]);
  if (prev == null) return base;
  const trend = score > prev ? 'up' : score < prev ? 'down' : 'same';
  return `${pick(ROUND_NOTE[trend])} ${base}`;
}

// ---------------------------------------------------------------------------
async function main() {
  const [course] = await q(`select id from courses where course_code=$1 and is_active`, [COURSE_CODE]);
  if (!course) throw new Error(`run npm run db:seed:demo-rounds first (no ${COURSE_CODE})`);
  const existing = await q(`select id from evaluation_series where code=$1 and course_id=$2 and is_active`, [SERIES_CODE, course.id]);
  if (existing.length) throw new Error(`series ${SERIES_CODE} already exists; delete it first`);

  const [version] = await q(
    `select v.id from form_versions v join forms f on f.id=v.form_id join statuses s on s.id=v.status_id
     where f.name=$1 and f.is_active and v.is_active and v.published_at is not null and s.code='ACTIVE'
       and exists (select 1 from rubrics r where r.form_version_id=v.id and r.is_active)
     order by v.version_no desc limit 1`, [FORM_NAME]);
  if (!version) throw new Error(`form "${FORM_NAME}" has no published version with a rubric`);
  const [rubric] = await q(`select id from rubrics where form_version_id=$1 and is_active limit 1`, [version.id]);
  const sections = await q(
    `select s.sort_order, s.label,
       (select f.id from form_fields f where f.form_section_id=s.id and f.is_active and f.field_type='radio' limit 1) radio,
       (select f.id from form_fields f where f.form_section_id=s.id and f.is_active and f.field_type='textarea' limit 1) comment,
       (select c.id from rubric_criteria c join form_fields f on f.id=c.field_id where c.rubric_id=$2 and c.is_active and f.form_section_id=s.id limit 1) criterion
     from form_sections s where s.form_version_id=$1 and s.is_active order by s.sort_order`, [version.id, rubric.id]);
  const options = await q(
    `select o.id, o.field_id, o.score from form_field_options o where o.is_active and o.field_id = any($1::uuid[])`,
    [sections.map((s) => s.radio)]);
  const optionFor = (fieldId, score) => options.find((o) => o.field_id === fieldId && Number(o.score) === score).id;

  const users = await q(`select id, username from users where is_active and username = any($1)`, [[COORDINATOR, ...TEACHERS]]);
  const userId = Object.fromEntries(users.map((u) => [u.username, u.id]));
  const groups = await q(
    `select distinct g.id, g.name from groups g join group_members m on m.group_id=g.id and m.is_active
     where m.course_id=$1 and g.is_active order by g.name`, [course.id]);

  // ---- ซีรีส์ ----
  const series = await api(COORDINATOR, 'POST', '/evaluation-series', {
    course_id: course.id,
    code: SERIES_CODE,
    name: 'ประเมินวงรอบ ปีการศึกษา 2569',
    description: 'ประเมินความก้าวหน้าโครงงานทีม 4 วงรอบต่อปีการศึกษา อาจารย์ 3 ท่านแบ่งหัวข้อประเมิน 8 หัวข้อ',
    total_rounds: 4,
    score_method: 'AVERAGE',
  });
  console.log('series', series.id);

  const scores = {}; // `${team}|${section}` -> last score
  for (const round of ROUNDS) {
    const created = await api(COORDINATOR, 'POST', '/evaluator-assignment', {
      title: `ประเมินวงรอบที่ ${round.no} ปีการศึกษา 2569`,
      description: `วงรอบที่ ${round.no}: ประเมินความก้าวหน้าโครงงานทีม 8 หัวข้อ`,
      evaluation_type: 'committee',
      course_id: course.id,
      form_version_id: version.id,
      rubric_id: rubric.id,
      evaluator_user_ids: TEACHERS.map((t) => userId[t]),
      targets: groups.map((g) => ({ type: 'group', id: g.id })),
      topic_split: TEACHERS.map((t) => ({ evaluator_user_id: userId[t], rubric_criteria_ids: SPLIT[t].map((n) => sections[n - 1].criterion) })),
      // เปิดไว้ชั่วคราวเพื่อส่งคะแนน แล้วค่อยปรับวันที่จริงด้านล่าง
      start_at: thaiToIso(round.start),
      due_at: new Date(Date.now() + 2 * 3600_000).toISOString(),
      can_resubmit: false,
      max_attempts: 1,
      series_id: series.id,
      round_no: round.no,
      weight: 25,
    });
    console.log(`round ${round.no} assignment ${created.id}`);

    let submitted = 0;
    for (const teacher of TEACHERS) {
      const tasks = (await api(teacher, 'GET', `/evaluation/my-tasks?page=0&page_size=100&course_id=${course.id}`)).tasks
        .filter((t) => t.assignment.id === created.id);
      for (const task of tasks) {
        const teamIndex = groups.findIndex((g) => g.name === task.target.name);
        const profile = TEAM_PROFILE[teamIndex];
        const values = [];
        for (const n of SPLIT[teacher]) {
          const s = sections[n - 1];
          const key = `${teamIndex}|${n}`;
          const prev = scores[key];
          const target = profile.start + SECTION_BIAS[n - 1] + profile.trend * (round.no - 1) + (rand() - 0.5) * 0.8;
          // ไม่กระโดดเกิน 1.5 ต่อรอบ ให้ดูสมจริง
          const score = clamp(prev == null ? target : Math.max(prev - 1, Math.min(prev + 1.5, target)));
          scores[key] = score;
          values.push({ field_id: s.radio, option_ids: [optionFor(s.radio, score)] });
          values.push({ field_id: s.comment, value_text: commentFor(n, score, prev) });
        }
        await api(teacher, 'PUT', `/evaluation/my-tasks/${task.id}/response`, { values, submit: true });
        submitted += 1;
      }
    }
    console.log(`  submitted ${submitted} responses`);

    // ---- ปรับวันที่ให้เป็นปฏิทินจริง (เวลาไทยเก็บแบบ local ตาม time.util) ----
    await q(`update evaluation_assignments set start_at=$2::timestamp, due_at=$3::timestamp where id=$1`,
      [created.id, round.start.replace('T', ' '), round.due.replace('T', ' ')]);
    // ส่งคะแนนกระจายในช่วง 7-1 วันก่อนครบกำหนด
    await q(
      `update evaluation_responses r set
         started_at = t.ts - interval '40 minutes', submitted_at = t.ts, created_at = t.ts - interval '40 minutes', updated_at = t.ts
       from (select r2.id, ($2::timestamp - interval '1 day' * (1 + floor(random()*6)) - interval '1 minute' * floor(random()*600)) ts
             from evaluation_responses r2 join evaluation_tasks k on k.id=r2.evaluation_task_id
             join assignment_matches m on m.id=k.assignment_match_id where m.assignment_id=$1) t
       where r.id=t.id`, [created.id, round.due.replace('T', ' ')]);
    await q(
      `update evaluation_tasks k set started_at=r.started_at, completed_at=r.submitted_at
       from evaluation_responses r, assignment_matches m
       where r.evaluation_task_id=k.id and m.id=k.assignment_match_id and m.assignment_id=$1`, [created.id]);
    await q(`update evaluation_results set calculated_at=(select max(submitted_at) from evaluation_responses r join evaluation_tasks k on k.id=r.evaluation_task_id join assignment_matches m on m.id=k.assignment_match_id where m.assignment_id=$1) where assignment_id=$1`, [created.id]);

    // ---- ปิดงวด + ประกาศผล (ผ่าน API) แล้วย้อนวันให้ตรงปฏิทิน ----
    await api(COORDINATOR, 'POST', `/evaluator-assignment/${created.id}/close`);
    await api(COORDINATOR, 'POST', `/evaluator-assignment/${created.id}/release`);
    await q(
      `update evaluation_assignments set closed_at=$2::timestamp + interval '1 day', results_released_at=$2::timestamp + interval '3 day' where id=$1`,
      [created.id, round.due.replace('T', ' ')]);
  }

  // แจ้งเตือนที่เกิดระหว่าง seed (มอบหมาย/ประกาศผล) ทำเป็นอ่านแล้ว ไม่ให้กระดิ่งรก
  await q(`update notifications set read_at=created_at where read_at is null and (dedupe_key like 'assigned:%' or dedupe_key like 'released:%') and created_at > now() - interval '1 hour'`);
  console.log('done');
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => db.end());
