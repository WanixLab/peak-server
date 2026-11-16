import { loadAppSettings } from '../config/app-settings';

/**
 * Resolves the database URL and schema.
 *
 * DB_SCHEMA (optional, else app.setting.json database.schema for APP_ENV) picks the Postgres schema, e.g. peak_dev / peak_test.
 * When it is set it overrides `?schema=` in DATABASE_URL, so the same
 * database can be pointed at another schema by changing one variable.
 */
export function resolveDatabaseConfig(env: NodeJS.ProcessEnv = process.env) {
  const rawUrl = env.DATABASE_URL;
  if (!rawUrl) throw new Error('DATABASE_URL is not set');

  const url = new URL(rawUrl);
  const schema =
    env.DB_SCHEMA?.trim() ||
    loadAppSettings(env).database.schema ||
    url.searchParams.get('schema') ||
    undefined;
  if (schema && !/^[A-Za-z_][A-Za-z0-9_]*$/.test(schema)) {
    throw new Error(`Invalid DB_SCHEMA: ${schema}`);
  }
  if (schema) url.searchParams.set('schema', schema);

  return { url: url.toString(), schema };
}
