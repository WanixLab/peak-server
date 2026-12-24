import { loadAppSettings, resolveAppEnv } from './app-settings';

/**
 * ลำดับความสำคัญ: env var > app.setting.json environments.<APP_ENV> > app.setting.json
 * ความลับ (DATABASE_URL, JWT_*_SECRET, VALKEY_PASSWORD, SMTP_USER/PASS) มาจาก env เท่านั้น
 */
const int = (value: string | undefined, fallback: number) =>
  value !== undefined && value !== '' ? parseInt(value, 10) : fallback;

export default () => {
  const s = loadAppSettings();

  return {
    env: process.env.NODE_ENV ?? 'development',
    appEnv: resolveAppEnv(),
    port: int(process.env.PORT, s.app.port),
    database: {
      url: process.env.DATABASE_URL,
      schema: process.env.DB_SCHEMA || s.database.schema || undefined,
    },
    cors: {
      // ต้องระบุให้ชัด ใช้ '*' ไม่ได้ เพราะเปิด credentials (cookie) ไว้
      origins: process.env.CORS_ORIGINS
        ? process.env.CORS_ORIGINS.split(',')
            .map((origin) => origin.trim())
            .filter(Boolean)
        : s.cors.origins,
    },
    // Valkey (Redis protocol). VALKEY_* is the primary naming; REDIS_* kept as fallback.
    redis: {
      host: process.env.VALKEY_HOST ?? process.env.REDIS_HOST ?? s.redis.host,
      port: int(
        process.env.VALKEY_PORT ?? process.env.REDIS_PORT,
        s.redis.port,
      ),
      password:
        process.env.VALKEY_PASSWORD || process.env.REDIS_PASSWORD || undefined,
    },
    jwt: {
      secret: process.env.JWT_SECRET,
      accessTtl: process.env.JWT_ACCESS_TTL ?? s.jwt.accessTtl,
      refreshSecret: process.env.JWT_REFRESH_SECRET,
      refreshTtl: process.env.JWT_REFRESH_TTL ?? s.jwt.refreshTtl,
    },
    auth: {
      lockout: {
        maxAttempts: int(
          process.env.AUTH_LOCKOUT_MAX_ATTEMPTS,
          s.auth.lockout.maxAttempts,
        ),
        durationSec: int(
          process.env.AUTH_LOCKOUT_DURATION_SEC,
          s.auth.lockout.durationSec,
        ),
      },
      idleTimeoutSec: int(
        process.env.AUTH_IDLE_TIMEOUT_SEC,
        s.auth.idleTimeoutSec,
      ),
      rememberMeSec: int(
        process.env.AUTH_REMEMBER_ME_SEC,
        s.auth.rememberMeSec,
      ),
      logStatusCode: process.env.AUTH_LOG_STATUS_CODE ?? s.auth.logStatusCode,
    },
    // อีเมลแจ้งเตือน (SMTP) — host ว่าง = ปิดการส่งอีเมล (ยังแจ้งเตือนในระบบตามปกติ)
    mail: {
      host: process.env.SMTP_HOST || s.mail.host || undefined,
      port: int(process.env.SMTP_PORT, s.mail.port),
      secure: process.env.SMTP_SECURE
        ? process.env.SMTP_SECURE === 'true'
        : s.mail.secure,
      user: process.env.SMTP_USER || undefined,
      pass: process.env.SMTP_PASS || undefined,
      from: process.env.MAIL_FROM ?? s.mail.from,
      // Brevo Transactional API — ตั้ง BREVO_API_KEY แล้วจะส่งผ่าน Brevo แทน SMTP
      brevoApiKey: process.env.BREVO_API_KEY || undefined,
      // หน้าตา/ข้อความของอีเมล — แก้ที่ app.setting.json เท่านั้น
      subjectPrefix: s.mail.subjectPrefix ?? '',
      branding: s.mail.branding,
      labels: s.mail.labels ?? {},
      templates: s.mail.templates ?? {},
    },
    notification: {
      // URL หน้าเว็บ (client) สำหรับลิงก์ในอีเมล
      appUrl: (process.env.APP_URL ?? s.notification.appUrl).replace(
        /\/+$/,
        '',
      ),
      // เตือนผู้ประเมินที่ยังไม่ส่ง ก่อนครบกำหนดกี่ชั่วโมง
      reminderHours: int(
        process.env.NOTIFY_REMINDER_HOURS,
        s.notification.reminderHours,
      ),
    },
    throttle: {
      ttlSec: int(process.env.THROTTLE_TTL_SEC, s.throttle.ttlSec),
      limit: int(process.env.THROTTLE_LIMIT, s.throttle.limit),
    },
    // ไฟล์ application log / request log (ดู src/logging)
    log: {
      dir: process.env.LOG_DIR || s.log.dir,
      level: process.env.LOG_LEVEL || s.log.level,
      maxFileSize: s.log.maxFileSize,
      maxFiles: s.log.maxFiles,
    },
  };
};
