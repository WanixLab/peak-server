import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { resolveDatabaseConfig } from '../src/database/database-url';

// Seeds the minimum lookup rows + one admin user so the auth flow is runnable.
// The DB has no unique constraint on `code`, so we find-or-create by code.
const { url: connectionString, schema } = resolveDatabaseConfig();
const adapter = new PrismaPg(
  {
    connectionString,
    ...(schema ? { options: `-c search_path="${schema}",public` } : {}),
  },
  schema ? { schema } : undefined,
);
const prisma = new PrismaClient({ adapter });
const SYSTEM = 'system';

async function findOrCreateStatus(code: string, name: string) {
  const existing = await prisma.statuses.findFirst({ where: { code } });
  if (existing) return existing;
  return prisma.statuses.create({
    data: { code, name, is_active: true, created_by: SYSTEM },
  });
}

async function main() {
  const active = await findOrCreateStatus('ACTIVE', 'Active');
  await findOrCreateStatus('INACTIVE', 'Inactive');
  await findOrCreateStatus('ARCHIVED', 'Archived');
  // หน้าบ้านใช้ DRAFT ตอน "บันทึกฉบับร่าง" (เช่นกลุ่มสิทธิ์) — ต้องมีตั้งแต่ DB เปล่า
  await findOrCreateStatus('DRAFT', 'Draft');

  let adminType = await prisma.user_types.findFirst({
    where: { code: 'ADMIN' },
  });
  adminType ??= await prisma.user_types.create({
    data: {
      status_id: active.id,
      code: 'ADMIN',
      name: 'Administrator',
      is_active: true,
      created_by: SYSTEM,
    },
  });

  const email = 'admin@wanix.com';
  const existingUser = await prisma.user.findFirst({ where: { email } });
  if (!existingUser) {
    await prisma.user.create({
      data: {
        status_id: active.id,
        user_type_id: adminType.id,
        username: 'admin',
        name: 'Admin',
        email,
        password: await bcrypt.hash('P@ssw0rd!', 10),
        is_active: true,
        created_by: SYSTEM,
      },
    });
  }

  console.log(`Seed complete: ${email} / P@ssw0rd!`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
