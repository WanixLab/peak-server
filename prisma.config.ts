import 'dotenv/config';
import { defineConfig } from 'prisma/config';
import { resolveDatabaseConfig } from './src/database/database-url';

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
    // DB_SCHEMA (if set) replaces ?schema= so push / db execute / studio
    // all target the same schema as the running server.
    url: resolveDatabaseConfig().url,
  },
});
