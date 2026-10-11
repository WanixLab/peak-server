import { BadRequestException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

/** Convert API status codes to database foreign keys without mutating the request. */
export type ResolvedStatusCodes<T> = {
  [
    K in keyof T as K extends 'status_code'
      ? 'status_id'
      : K extends 'version_status_code'
        ? 'version_status_id'
        : K extends 'initial_version_status_code'
          ? 'initial_version_status_id'
          : K
  ]: T[K];
};

export async function resolveStatusCodes<T extends object>(
  prisma: PrismaService,
  input: T,
): Promise<ResolvedStatusCodes<T>> {
  const result: Record<string, unknown> = Object.fromEntries(
    Object.entries(input),
  );
  const fields = [
    'status_code',
    'version_status_code',
    'initial_version_status_code',
  ] as const;
  const supplied = fields.filter((field) => result[field] !== undefined);
  if (supplied.length) {
    const codes = supplied.map((field) => result[field]);
    if (codes.some((code) => typeof code !== 'string' || !code.trim())) {
      throw new BadRequestException('Status code must be a non-empty string');
    }
    const statuses = await prisma.statuses.findMany({
      where: { code: { in: codes as string[] }, is_active: true },
      select: { id: true, code: true },
    });
    for (const field of supplied) {
      const status = statuses.find((row) => row.code === result[field]);
      if (!status)
        throw new BadRequestException(
          `Unknown or inactive status code: ${String(result[field])}`,
        );
      result[field.replace(/_code$/, '_id')] = status.id;
    }
  }
  for (const field of fields) delete result[field];
  return result as ResolvedStatusCodes<T>;
}
