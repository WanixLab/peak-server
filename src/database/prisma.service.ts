import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';

// Prisma 7 connects through a driver adapter instead of an engine-managed URL.
// The pg adapter ignores the `?schema=` query param that the old engine honoured,
// so pull it out of DATABASE_URL and pass it explicitly.
function createAdapter(): PrismaPg {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is not set');
  }
  const schema =
    new URL(connectionString).searchParams.get('schema') ?? undefined;
  return new PrismaPg({ connectionString }, schema ? { schema } : undefined);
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
