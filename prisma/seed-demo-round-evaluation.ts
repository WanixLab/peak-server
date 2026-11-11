import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { resolveDatabaseConfig } from '../src/database/database-url';

/**
 * ข้อมูลตัวอย่าง "ประเมินวงรอบ ปีการศึกษา 2569" — รันซ้ำได้ (อัปเดตของเดิม ไม่สร้างซ้ำ)
 *   npm run db:seed:demo-rounds
 *
 * สร้าง: รายวิชาทีม SE491 (สาขาวิชาวิศวกรรมซอฟต์แวร์), อาจารย์ 4 คน (ผู้ประสานงาน 1 + ผู้ประเมิน 3),
 * 9 ทีม (นักศึกษาทีมละ 9-10 คน ตามตำแหน่ง + พี่ที่ปรึกษา 1-2 คน), กลุ่มสิทธิ์ตัวอย่างพร้อมขอบเขตภาควิชา
 * ทุกบัญชีใช้รหัสผ่าน DEMO_PASSWORD และอีเมล <username>@peak.test
 *
 * งานประเมิน 4 วงรอบและคะแนนสร้างผ่าน API (ดู scripts ที่ใช้คู่กัน) เพื่อให้คิดคะแนนด้วยระบบจริง
 */
const DEMO_PASSWORD = 'P@ssw0rd!';
const BY = 'seed-demo-rounds';
const COURSE = {
  code: 'SE491',
  name: 'โครงงานวิศวกรรมซอฟต์แวร์แบบทีม',
  description: 'รายวิชาทีม ปีการศึกษา 2569 ประเมินวงรอบ 4 ครั้งต่อปี',
};
const DEPARTMENT_NAME = 'สาขาวิชาวิศวกรรมซอฟต์แวร์';
const FACULTY_NAME = 'คณะวิทยาการสารสนเทศ';
const ADMISSION_YEAR = 2566;

if (process.env.NODE_ENV === 'production') {
  throw new Error('Refusing to seed demo data in production');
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

/** ตำแหน่งในทีม — Team Leader และ ... Manager มีได้ทีมละ 1 คน */
const POSITIONS = [
  'Team Leader',
  'Planning Manager',
  'Planning Engineer',
  'Development Manager',
  'Development Engineer',
  'Quality Manager',
  'Quality Engineer',
  'Support Manager',
  'Support Engineer',
];
/** ทีมที่มี 10 คน ได้ Engineer เพิ่ม 1 คน (สลับฝ่ายกันไป) */
const EXTRA_ENGINEERS = [
  'Development Engineer',
  'Quality Engineer',
  'Planning Engineer',
  'Support Engineer',
];

const TEAMS = [
  { name: 'T1 บริษัท ByteCraft Solutions', size: 10, coaches: 2 },
  { name: 'T2 บริษัท CodeNova', size: 9, coaches: 1 },
  { name: 'T3 บริษัท SeaLogic Systems', size: 10, coaches: 1 },
  { name: 'T4 บริษัท PixelForge', size: 9, coaches: 2 },
  { name: 'T5 บริษัท TTT Brother', size: 10, coaches: 1 },
  { name: 'T6 บริษัท CloudNest', size: 9, coaches: 1 },
  { name: 'T7 บริษัท NovaSoft', size: 10, coaches: 2 },
  { name: 'T8 บริษัท DataHarbor', size: 9, coaches: 1 },
  { name: 'T9 บริษัท AgileWorks', size: 10, coaches: 2 },
];

export const TEACHERS = [
  {
    username: 'se.coordinator',
    name: 'ผศ.ดร.วีรยุทธ ศรีสวัสดิ์',
    role: 'ผู้ประสานงานรายวิชา (สร้าง/จัดการงานประเมิน)',
  },
  {
    username: 'se.teacher1',
    name: 'อ.ดร.กมลชนก วงศ์ไพบูลย์',
    role: 'ผู้ประเมิน หัวข้อ 1-3',
  },
  {
    username: 'se.teacher2',
    name: 'ผศ.ณัฐวุฒิ แก้วประเสริฐ',
    role: 'ผู้ประเมิน หัวข้อ 4-5',
  },
  {
    username: 'se.teacher3',
    name: 'อ.พิมพ์ลดา ธนากร',
    role: 'ผู้ประเมิน หัวข้อ 6-8',
  },
];

const FIRST = [
  'ธนกร',
  'ปภาวี',
  'ณัฐพล',
  'ศิริพร',
  'กิตติพัฒน์',
  'วรัญญา',
  'ภูมิพัฒน์',
  'ชนิดา',
  'ธีรเดช',
  'พิชญา',
  'อนุชา',
  'กัญญาณัฐ',
  'ปิยะพงษ์',
  'สุภาวดี',
  'จิรายุ',
  'นภัสสร',
  'วิศรุต',
  'อรอุมา',
  'ศุภกร',
  'เบญจมาศ',
  'ธนวัฒน์',
  'ชลธิชา',
  'ปัณณวัฒน์',
  'รัตนาภรณ์',
  'กฤษดา',
  'ณิชาภัทร',
  'พงศกร',
  'มณีรัตน์',
  'สิรภพ',
  'ปวีณา',
];
const LAST = [
  'ทองดี',
  'ศรีสุข',
  'วงศ์สวัสดิ์',
  'แก้วมณี',
  'บุญเรือง',
  'จันทร์หอม',
  'สุขประเสริฐ',
  'พรหมมา',
  'ชัยมงคล',
  'ศักดิ์ดี',
  'ประเสริฐวงศ์',
  'นาคสวัสดิ์',
  'อินทร์แก้ว',
  'รุ่งเรือง',
  'มีสุข',
  'เพชรรัตน์',
  'สมบูรณ์ชัย',
  'ทองคำ',
  'วัฒนกุล',
  'ศรีวงศ์',
];
const nameOf = (i: number) =>
  `${FIRST[i % FIRST.length]} ${LAST[(i * 7 + 3) % LAST.length]}`;

const STUDENT_GROUP = 'ผู้เรียน (Student)';
/** กลุ่มอาจารย์สาขา SE = เมนูของกลุ่มผู้สอน + ขอบเขตภาควิชา SE (กลุ่มผู้สอนจริงยังเป็น DRAFT) */
const TEACHER_GROUP = '[ตัวอย่าง] อาจารย์ สาขาวิศวกรรมซอฟต์แวร์';
const TEACHER_GROUP_SOURCE = 'ผู้สอน (Instructor)';

function must<T>(label: string, row: T | null): T {
  if (!row) throw new Error(`Not found: ${label}`);
  return row;
}

async function main() {
  const now = new Date();
  const active = await must(
    'status ACTIVE',
    await prisma.statuses.findFirst({
      where: { code: 'ACTIVE', is_active: true },
    }),
  );
  const typeId = async (code: string) =>
    (
      await must(
        `user_type ${code}`,
        await prisma.user_types.findFirst({ where: { code, is_active: true } }),
      )
    ).id;
  const [teacherType, studentType, advisorType, leaderType, memberType] =
    await Promise.all(
      ['TEACHER', 'STUDENT', 'ADVISOR', 'LEADER', 'MEMBER'].map(typeId),
    );
  const department = await must(
    DEPARTMENT_NAME,
    await prisma.departments.findFirst({
      where: {
        name: DEPARTMENT_NAME,
        is_active: true,
        faculties: { name: FACULTY_NAME, is_active: true },
      },
      select: { id: true, faculty_id: true },
    }),
  );

  // ---- รายวิชา ----
  const course =
    (await prisma.courses.findFirst({
      where: { course_code: COURSE.code, is_active: true },
    })) ??
    (await prisma.courses.create({
      data: {
        course_code: COURSE.code,
        name: COURSE.name,
        description: COURSE.description,
        assessment_type: 'group',
        department_id: department.id,
        status_id: active.id,
        created_by: BY,
      },
    }));

  // ---- กลุ่มสิทธิ์อาจารย์ SE (คัดลอกเมนูผู้สอน + ขอบเขต SE) ----
  const source = await must(
    TEACHER_GROUP_SOURCE,
    await prisma.group_permissions.findFirst({
      where: { name: TEACHER_GROUP_SOURCE, is_active: true },
      select: {
        group_permission_details: {
          where: { is_active: true },
          select: { menu_id: true, menu_action_id: true },
        },
      },
    }),
  );
  const teacherGroup =
    (await prisma.group_permissions.findFirst({
      where: { name: TEACHER_GROUP, is_active: true },
    })) ??
    (await prisma.group_permissions.create({
      data: {
        name: TEACHER_GROUP,
        description: 'ข้อมูลตัวอย่าง: อาจารย์สาขา SE เห็นงานของรายวิชาในสาขา',
        status_id: active.id,
        created_by: BY,
      },
    }));
  await prisma.group_permissions.update({
    where: { id: teacherGroup.id },
    data: { status_id: active.id },
  });
  await prisma.group_permission_details.deleteMany({
    where: { group_permission_id: teacherGroup.id },
  });
  await prisma.group_permission_details.createMany({
    data: source.group_permission_details.map((d) => ({
      ...d,
      group_permission_id: teacherGroup.id,
      created_by: BY,
    })),
  });
  await prisma.group_permission_scopes.deleteMany({
    where: { group_permission_id: teacherGroup.id },
  });
  await prisma.group_permission_scopes.create({
    data: {
      group_permission_id: teacherGroup.id,
      faculty_id: department.faculty_id,
      department_id: department.id,
      created_by: BY,
    },
  });
  const studentGroup = await must(
    STUDENT_GROUP,
    await prisma.group_permissions.findFirst({
      where: { name: STUDENT_GROUP, is_active: true },
    }),
  );

  const password = await bcrypt.hash(DEMO_PASSWORD, 10);
  const upsertUser = async (
    username: string,
    name: string,
    userTypeId: string,
    permissionGroupId: string,
  ) => {
    const data = {
      name,
      email: `${username}@peak.test`,
      password,
      user_type_id: userTypeId,
      status_id: active.id,
      must_change_password: false,
      failed_login_attempts: 0,
      locked_until: null,
    };
    const existing = await prisma.user.findFirst({
      where: { username, is_active: true },
    });
    const user = existing
      ? await prisma.user.update({
          where: { id: existing.id },
          data: { ...data, updated_by: BY, updated_at: now },
        })
      : await prisma.user.create({
          data: { ...data, username, created_by: BY },
        });
    await prisma.group_permission_users.deleteMany({
      where: { user_id: user.id },
    });
    await prisma.group_permission_users.create({
      data: {
        user_id: user.id,
        group_permission_id: permissionGroupId,
        created_by: BY,
      },
    });
    return user;
  };

  for (const t of TEACHERS)
    await upsertUser(t.username, t.name, teacherType, teacherGroup.id);

  // ---- ทีม ----
  let studentNo = 0;
  let coachNo = 0;
  for (const [teamIndex, team] of TEAMS.entries()) {
    const group =
      (await prisma.groups.findFirst({
        where: { name: team.name, is_active: true },
      })) ??
      (await prisma.groups.create({
        data: {
          name: team.name,
          description: `ทีมรายวิชา ${COURSE.code} ปีการศึกษา 2569`,
          created_by: BY,
        },
      }));
    await prisma.group_members.deleteMany({
      where: { group_id: group.id, course_id: course.id },
    });

    const positions = [
      ...POSITIONS,
      ...(team.size === 10
        ? [EXTRA_ENGINEERS[teamIndex % EXTRA_ENGINEERS.length]]
        : []),
    ];
    for (const position of positions) {
      studentNo += 1;
      const code = `6616${String(studentNo).padStart(4, '0')}`;
      const name = nameOf(studentNo + teamIndex * 3);
      const user = await upsertUser(code, name, studentType, studentGroup.id);
      const studentData = {
        name,
        student_code: code,
        admission_year: ADMISSION_YEAR,
        department_id: department.id,
        status_id: active.id,
      };
      const student = await prisma.students.findFirst({
        where: { user_id: user.id, is_active: true },
      });
      if (student)
        await prisma.students.update({
          where: { id: student.id },
          data: { ...studentData, updated_by: BY, updated_at: now },
        });
      else
        await prisma.students.create({
          data: { ...studentData, user_id: user.id, created_by: BY },
        });
      await prisma.group_members.create({
        data: {
          course_id: course.id,
          group_id: group.id,
          user_id: user.id,
          role_id: position === 'Team Leader' ? leaderType : memberType,
          position,
          created_by: BY,
        },
      });
    }
    for (let c = 0; c < team.coaches; c += 1) {
      coachNo += 1;
      const username = `se.coach${String(coachNo).padStart(2, '0')}`;
      const user = await upsertUser(
        username,
        `พี่${nameOf(coachNo * 5 + 11)}`,
        advisorType,
        studentGroup.id,
      );
      await prisma.group_members.create({
        data: {
          course_id: course.id,
          group_id: group.id,
          user_id: user.id,
          role_id: advisorType,
          position: 'พี่ที่ปรึกษา',
          created_by: BY,
        },
      });
    }
    console.log(
      `${team.name}: นักศึกษา ${positions.length} คน, พี่ที่ปรึกษา ${team.coaches} คน`,
    );
  }
  console.log(
    `\nรายวิชา ${COURSE.code} id=${course.id}  นักศึกษา ${studentNo} คน  พี่ที่ปรึกษา ${coachNo} คน  รหัสผ่าน ${DEMO_PASSWORD}`,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
