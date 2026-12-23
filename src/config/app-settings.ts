import { readFileSync } from 'fs';
import { resolve } from 'path';
import type { LogSettings } from '../logging/log-files';
import type { MailBranding } from '../modules/notification/mail-template.renderer';

/**
 * โหลด app.setting.json (ค่าที่ไม่ใช่ความลับ) แล้ว merge ส่วน environments.<APP_ENV>
 * ทับค่าพื้นฐาน — APP_ENV: local | dev | uat | production (ไม่ตั้ง = local)
 * env var ยังทับค่าในไฟล์ได้เสมอ (ดู configuration.ts)
 */
export const APP_ENVS = ['local', 'dev', 'uat', 'production'] as const;
export type AppEnv = (typeof APP_ENVS)[number];

export interface AppSettings {
  app: { name: string; port: number; timezone: string };
  cors: { origins: string[] };
  database: { schema: string | null };
  redis: { host: string; port: number };
  jwt: { accessTtl: string; refreshTtl: string };
  auth: {
    lockout: { maxAttempts: number; durationSec: number; windowSec: number };
    idleTimeoutSec: number;
    rememberMeSec: number;
    logStatusCode: string;
  };
  mail: {
    host: string;
    port: number;
    secure: boolean;
    from: string;
    subjectPrefix?: string;
    branding: MailBranding;
    labels?: Record<string, string>;
    templates?: Record<string, Record<string, string>>;
  };
  notification: { appUrl: string; reminderHours: number };
  throttle: { ttlSec: number; limit: number };
  log: LogSettings;
}

type Json = Record<string, unknown>;

function isObject(v: unknown): v is Json {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function deepMerge(base: Json, override: Json): Json {
  const out: Json = { ...base };
  for (const [key, value] of Object.entries(override)) {
    out[key] =
      isObject(value) && isObject(base[key])
        ? deepMerge(base[key], value)
        : value;
  }
  return out;
}

export function resolveAppEnv(env: NodeJS.ProcessEnv = process.env): AppEnv {
  const value = (env.APP_ENV ?? 'local').trim() as AppEnv;
  if (!APP_ENVS.includes(value)) {
    throw new Error(
      `Invalid APP_ENV: ${value} (expected ${APP_ENVS.join(' | ')})`,
    );
  }
  return value;
}

let cached: { env: AppEnv; settings: AppSettings } | undefined;

export function loadAppSettings(
  env: NodeJS.ProcessEnv = process.env,
): AppSettings {
  const appEnv = resolveAppEnv(env);
  if (cached?.env === appEnv) return cached.settings;

  const file = resolve(
    env.APP_SETTINGS_PATH ?? resolve(process.cwd(), 'app.setting.json'),
  );
  const raw = JSON.parse(readFileSync(file, 'utf8')) as Json;
  const { environments, ...base } = raw;
  delete base.$comment;
  const overrides = isObject(environments) ? environments[appEnv] : undefined;
  const settings = deepMerge(
    base,
    isObject(overrides) ? overrides : {},
  ) as unknown as AppSettings;

  cached = { env: appEnv, settings };
  return settings;
}
