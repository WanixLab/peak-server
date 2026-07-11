import 'dotenv/config';
import { defineConfig, env } from 'prisma/config';

// Prisma 7 no longer reads the connection URL from `schema.prisma` or auto-loads
// `.env`. Migration / introspection commands (migrate, db pull, db push, studio)
// get the URL from here; the runtime client gets it via the pg driver adapter
// (see src/database/prisma.service.ts).
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    seed: 'ts-node prisma/seed.ts',
  },
  datasource: {
    url: env('DATABASE_URL'),
  },
});
