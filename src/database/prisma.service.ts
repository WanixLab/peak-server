import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { resolveDatabaseConfig } from './database-url';

// Prisma 7 connects through a driver adapter instead of an engine-managed URL.
// The pg adapter ignores the `?schema=` query param, so pass the schema
// (DB_SCHEMA, or ?schema= in DATABASE_URL) explicitly.
function createAdapter(): PrismaPg {
  const { url: connectionString, schema } = resolveDatabaseConfig();
  // `schema` only qualifies model queries; raw SQL (views / get_* functions)
  // needs search_path set on the connection too.
  return new PrismaPg(
    {
      connectionString,
      ...(schema ? { options: `-c search_path="${schema}",public` } : {}),
    },
    schema ? { schema } : undefined,
  );
}

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor() {
    super({ adapter: createAdapter() });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
