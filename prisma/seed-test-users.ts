import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { resolveDatabaseConfig } from '../src/database/database-url';

/**
 * ผู้ใช้ทดสอบครบทุกชนิดผู้ใช้และทุกสถานการณ์สิทธิ์ — รันซ้ำได้ (อัปเดตของเดิม ไม่สร้างซ้ำ)
 *   npm run db:seed:test-users
 *
 * ทุกบัญชีใช้รหัสผ่านเดียวกัน (TEST_PASSWORD) และอีเมล <username>@peak.test
 * ห้ามรันกับ production
 *
 * ขอบเขตภาควิชา: "ภาควิชาหลัก" = ภาควิชาของรายวิชา MAIN_COURSE, "ภาควิชาอื่น" = ของ OTHER_COURSE
 */
const TEST_PASSWORD = 'P@ssw0rd!';
const MAIN_COURSE = process.env.TEST_MAIN_COURSE ?? 'MT102';
const OTHER_COURSE = process.env.TEST_OTHER_COURSE ?? 'NS301';
const BY = 'seed-test-users';

if (process.env.NODE_ENV === 'production') {
  throw new Error('Refusing to seed test users in production');
}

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

/** กลุ่มสิทธิ์ที่มีอยู่แล้ว (ชื่อตรงตัว) */
const GROUP = {
  SUPER_ADMIN: 'ผู้ดูแลระบบสูงสุด (Super Administrator)',
  ADMIN: 'ผู้ดูแลระบบ (Administrator)',
  ACADEMIC_ADMIN: 'ผู้ดูแลข้อมูลการศึกษา (Academic Administrator)',
  INSTRUCTOR: 'ผู้สอน (Instructor)',
  EVALUATOR: 'ผู้ประเมิน (Evaluator)',
  STUDENT: 'ผู้เรียน (Student)',
  GENERAL: 'ผู้ใช้ทั่วไป (General User)',
} as const;

/**
 * กลุ่มทดสอบที่สร้างใหม่ (สถานะ ACTIVE เสมอ) = คัดลอกเมนูจากกลุ่มต้นแบบ + ขอบเขตภาควิชา (ถ้ามี)
 * คัดลอกแทนการใช้กลุ่มจริง เพราะกลุ่มต้นแบบบางกลุ่มอาจยังเป็น DRAFT (ไม่มีผล)
 */
const TEST_GROUPS: {
  name: string;
  copyFrom: string;
  scope?: 'main' | 'other';
}[] = [
  { name: '[ทดสอบ] ผู้สอน ไม่มีขอบเขต', copyFrom: GROUP.INSTRUCTOR },
  { name: '[ทดสอบ] ผู้ประเมิน', copyFrom: GROUP.EVALUATOR },
  { name: '[ทดสอบ] ผู้ดูแลข้อมูลการศึกษา', copyFrom: GROUP.ACADEMIC_ADMIN },
  {
    name: '[ทดสอบ] ผู้สอน ขอบเขตภาควิชาหลัก',
    copyFrom: GROUP.INSTRUCTOR,
    scope: 'main',
  },
  {
    name: '[ทดสอบ] ผู้สอน ขอบเขตภาควิชาอื่น',
    copyFrom: GROUP.INSTRUCTOR,
    scope: 'other',
  },
  {
    name: '[ทดสอบ] ดูอย่างเดียว ขอบเขตภาควิชาหลัก',
    copyFrom: GROUP.GENERAL,
    scope: 'main',
  },
];

interface TestUser {
  username: string;
  name: string;
  type: string;
  groups: string[];
  status?: 'ACTIVE' | 'INACTIVE';
  mustChangePassword?: boolean;
  /** สร้างแถว students ด้วย (ชนิดนักศึกษา) */
  student?: boolean;
  scenario: string;
}

const USERS: TestUser[] = [
  {
    username: 'test.superadmin',
    name: 'ทดสอบ ผู้ดูแลระบบสูงสุด',
    type: 'ADMIN',
    groups: [GROUP.SUPER_ADMIN],
    scenario: 'ADMIN + กลุ่ม Super Admin: ทุกเมนู ทุกภาควิชา',
  },
  {
    username: 'test.admin',
    name: 'ทดสอบ ผู้ดูแลระบบ',
    type: 'ADMIN',
    groups: [GROUP.ADMIN],
    scenario: 'ADMIN + กลุ่ม Administrator: ทุกภาควิชา (ตามชนิดผู้ใช้)',
  },
  {
    username: 'test.sysmanager',
    name: 'ทดสอบ ผู้จัดการระบบ',
    type: 'SYSTEM_MANAGER',
    groups: [GROUP.ADMIN],
    scenario: 'SYSTEM_MANAGER + กลุ่ม Administrator: สิทธิ์ตามกลุ่มสิทธิ์',
  },
  {
    username: 'test.fullaccess.teacher',
    name: 'ทดสอบ อาจารย์ในกลุ่ม Super Admin',
    type: 'TEACHER',
    groups: [GROUP.SUPER_ADMIN],
    scenario: 'TEACHER แต่อยู่กลุ่ม Super Admin: สิทธิ์ตามกลุ่มสิทธิ์',
  },
  {
    username: 'test.academic',
    name: 'ทดสอบ เจ้าหน้าที่ข้อมูลการศึกษา',
    type: 'STAFF',
    groups: ['[ทดสอบ] ผู้ดูแลข้อมูลการศึกษา'],
    scenario: 'STAFF + Academic Administrator: จัดการข้อมูลการศึกษา',
  },
  {
    username: 'test.instructor.main',
    name: 'ทดสอบ อาจารย์ ภาควิชาหลัก',
    type: 'TEACHER',
    groups: ['[ทดสอบ] ผู้สอน ขอบเขตภาควิชาหลัก'],
    scenario:
      'MANAGE มอบหมาย + scope ภาควิชาหลัก: เห็น/จัดการงานของภาควิชาหลัก',
  },
  {
    username: 'test.instructor.other',
    name: 'ทดสอบ อาจารย์ ภาควิชาอื่น',
    type: 'TEACHER',
    groups: ['[ทดสอบ] ผู้สอน ขอบเขตภาควิชาอื่น'],
    scenario:
      'MANAGE มอบหมาย + scope ภาควิชาอื่น: ต้องไม่เห็นงานของภาควิชาหลัก',
  },
  {
    username: 'test.instructor.noscope',
    name: 'ทดสอบ อาจารย์ ไม่มีขอบเขต',
    type: 'TEACHER',
    groups: ['[ทดสอบ] ผู้สอน ไม่มีขอบเขต'],
    scenario:
      'MANAGE มอบหมาย ไม่มี scope: เห็นเฉพาะงานที่ตัวเองสร้าง สร้างงานใหม่ไม่ได้',
  },
  {
    username: 'test.viewer.main',
    name: 'ทดสอบ ผู้ดูอย่างเดียว ภาควิชาหลัก',
    type: 'STAFF',
    groups: ['[ทดสอบ] ดูอย่างเดียว ขอบเขตภาควิชาหลัก'],
    scenario: 'VIEW อย่างเดียว + scope ภาควิชาหลัก: เห็นงาน แต่ไม่มีปุ่มจัดการ',
  },
  {
    username: 'test.evaluator',
    name: 'ทดสอบ ผู้ประเมิน',
    type: 'TEACHER',
    groups: ['[ทดสอบ] ผู้ประเมิน'],
    scenario:
      'ผู้ประเมิน: งานประเมินของฉัน ประวัติ ดูผลเฉพาะคู่ที่ตัวเองประเมิน',
  },
  {
    username: 'test.advisor',
    name: 'ทดสอบ อาจารย์ที่ปรึกษา',
    type: 'ADVISOR',
    groups: ['[ทดสอบ] ผู้ประเมิน'],
    scenario: 'ชนิด ADVISOR + กลุ่มผู้ประเมิน',
  },
  {
    username: 'test.student',
    name: 'ทดสอบ นักศึกษา',
    type: 'STUDENT',
    groups: [GROUP.STUDENT],
    student: true,
    scenario: 'นักศึกษา: คะแนนของฉัน (เห็นหลังประกาศผล) และยื่นคำร้อง',
  },
  {
    username: 'test.leader',
    name: 'ทดสอบ หัวหน้ากลุ่ม',
    type: 'LEADER',
    groups: [GROUP.STUDENT],
    scenario: 'ชนิด LEADER + กลุ่มผู้เรียน',
  },
  {
    username: 'test.member',
    name: 'ทดสอบ สมาชิกกลุ่ม',
    type: 'MEMBER',
    groups: [GROUP.STUDENT],
    scenario: 'ชนิด MEMBER + กลุ่มผู้เรียน',
  },
  {
    username: 'test.general',
    name: 'ทดสอบ ผู้ใช้ทั่วไป',
    type: 'STAFF',
    groups: [GROUP.GENERAL],
    scenario: 'General User: VIEW หลายเมนู ไม่มี scope (เห็นเฉพาะงานของตัวเอง)',
  },
  {
    username: 'test.noperm',
    name: 'ทดสอบ ไม่มีสิทธิ์',
    type: 'TEACHER',
    groups: [],
    scenario: 'ไม่อยู่กลุ่มสิทธิ์ใดเลย: ทุก API ที่ต้องใช้สิทธิ์เมนูตอบ 403',
  },
  {
    username: 'test.inactive',
    name: 'ทดสอบ บัญชีปิดใช้งาน',
    type: 'TEACHER',
    groups: ['[ทดสอบ] ผู้สอน ไม่มีขอบเขต'],
    status: 'INACTIVE',
    scenario: 'สถานะ INACTIVE: เข้าสู่ระบบไม่ได้',
  },
  {
    username: 'test.mustchange',
    name: 'ทดสอบ ต้องเปลี่ยนรหัสผ่าน',
    type: 'TEACHER',
    groups: ['[ทดสอบ] ผู้ประเมิน'],
    mustChangePassword: true,
    scenario: 'must_change_password: ถูกบังคับเปลี่ยนรหัสผ่านหลังเข้าสู่ระบบ',
  },
];

function idOf<T extends { id: string }>(label: string, row: T | null): T {
  if (!row) throw new Error(`Not found: ${label}`);
  return row;
}

async function main() {
  const now = new Date();
  const [active, inactive] = await Promise.all([
    prisma.statuses
      .findFirst({ where: { code: 'ACTIVE', is_active: true } })
      .then((r) => idOf('status ACTIVE', r)),
    prisma.statuses
      .findFirst({ where: { code: 'INACTIVE', is_active: true } })
      .then((r) => idOf('status INACTIVE', r)),
  ]);
  const deptOf = async (courseCode: string) =>
    idOf(
      `course ${courseCode}`,
      await prisma.courses.findFirst({
        where: { course_code: courseCode, is_active: true },
        select: {
          id: true,
          department_id: true,
          departments: { select: { faculty_id: true, name: true } },
        },
      }),
    );
  const main = await deptOf(MAIN_COURSE);
  const other = await deptOf(OTHER_COURSE);
  const scopes = {
    main: {
      department_id: main.department_id,
      faculty_id: main.departments.faculty_id,
    },
    other: {
      department_id: other.department_id,
      faculty_id: other.departments.faculty_id,
    },
  };

  // ---- กลุ่มทดสอบ: คัดลอกเมนูจากกลุ่มต้นแบบ + ตั้งขอบเขต ----
  for (const g of TEST_GROUPS) {
    const source = await idOf(
      `group ${g.copyFrom}`,
      await prisma.group_permissions.findFirst({
        where: { name: g.copyFrom, is_active: true },
        select: {
          id: true,
          group_permission_details: {
            where: { is_active: true },
            select: { menu_id: true, menu_action_id: true },
          },
        },
      }),
    );
    const group =
      (await prisma.group_permissions.findFirst({
        where: { name: g.name, is_active: true },
      })) ??
      (await prisma.group_permissions.create({
        data: {
          name: g.name,
          description: 'กลุ่มสิทธิ์สำหรับทดสอบ (seed-test-users)',
          status_id: active.id,
          created_by: BY,
        },
      }));
    // ล้างของเดิมแล้วเขียนใหม่ให้ตรงต้นแบบเสมอ
    await prisma.group_permission_details.deleteMany({
      where: { group_permission_id: group.id },
    });
    await prisma.group_permission_details.createMany({
      data: source.group_permission_details.map((d) => ({
        ...d,
        group_permission_id: group.id,
        created_by: BY,
      })),
    });
    await prisma.group_permission_scopes.deleteMany({
      where: { group_permission_id: group.id },
    });
    if (g.scope) {
      await prisma.group_permission_scopes.create({
        data: {
          group_permission_id: group.id,
          ...scopes[g.scope],
          created_by: BY,
        },
      });
    }
    // ต้อง ACTIVE เสมอ ไม่งั้นสิทธิ์ไม่มีผล
    await prisma.group_permissions.update({
      where: { id: group.id },
      data: { status_id: active.id },
    });
  }

  // ---- ผู้ใช้ ----
  const password = await bcrypt.hash(TEST_PASSWORD, 10);
  let studentSeq = 0;
  for (const u of USERS) {
    const type = await idOf(
      `user_type ${u.type}`,
      await prisma.user_types.findFirst({
        where: { code: u.type, is_active: true },
      }),
    );
    const email = `${u.username}@peak.test`;
    const data = {
      name: u.name,
      email,
      password,
      user_type_id: type.id,
      status_id: u.status === 'INACTIVE' ? inactive.id : active.id,
      must_change_password: u.mustChangePassword ?? false,
      failed_login_attempts: 0,
      locked_until: null,
    };
    const existing = await prisma.user.findFirst({
      where: { username: u.username, is_active: true },
    });
    const user = existing
      ? await prisma.user.update({
          where: { id: existing.id },
          data: { ...data, updated_by: BY, updated_at: now },
        })
      : await prisma.user.create({
          data: { ...data, username: u.username, created_by: BY },
        });

    // กลุ่มสิทธิ์: ตั้งให้ตรงรายการเสมอ
    await prisma.group_permission_users.deleteMany({
      where: { user_id: user.id },
    });
    for (const groupName of u.groups) {
      const group = await idOf(
        `group ${groupName}`,
        await prisma.group_permissions.findFirst({
          where: { name: groupName, is_active: true },
        }),
      );
      await prisma.group_permission_users.create({
        data: {
          user_id: user.id,
          group_permission_id: group.id,
          created_by: BY,
        },
      });
    }

    if (u.student) {
      studentSeq += 1;
      const code = `TEST${String(studentSeq).padStart(4, '0')}`;
      const row = await prisma.students.findFirst({
        where: { user_id: user.id, is_active: true },
      });
      const studentData = {
        name: u.name,
        student_code: code,
        admission_year: now.getFullYear() + 543,
        department_id: main.department_id,
        status_id: active.id,
      };
      if (row)
        await prisma.students.update({
          where: { id: row.id },
          data: { ...studentData, updated_by: BY, updated_at: now },
        });
      else
        await prisma.students.create({
          data: { ...studentData, user_id: user.id, created_by: BY },
        });
    }
    console.log(`${u.username.padEnd(26)} ${u.type.padEnd(15)} ${u.scenario}`);
  }
  console.log(
    `\nรหัสผ่านทุกบัญชี: ${TEST_PASSWORD}  ภาควิชาหลัก: ${main.departments.name}  ภาควิชาอื่น: ${other.departments.name}`,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
