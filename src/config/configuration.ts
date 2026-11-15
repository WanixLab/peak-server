export default () => ({
  env: process.env.NODE_ENV ?? 'development',
  port: parseInt(process.env.PORT ?? '5000', 10),
  database: {
    url: process.env.DATABASE_URL,
    schema: process.env.DB_SCHEMA,
  },
  cors: {
    // Origin ของ frontend ที่อนุญาต (คั่นด้วย comma ถ้ามีหลายตัว)
    // ต้องระบุให้ชัด ใช้ '*' ไม่ได้ เพราะเปิด credentials (cookie) ไว้
    origins: (process.env.CORS_ORIGINS ?? 'http://localhost:3000')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
  },
  // Valkey (Redis protocol). VALKEY_* is the primary naming; REDIS_* kept as fallback.
  redis: {
    host: process.env.VALKEY_HOST ?? process.env.REDIS_HOST ?? 'localhost',
    port: parseInt(
      process.env.VALKEY_PORT ?? process.env.REDIS_PORT ?? '6379',
      10,
    ),
    password:
      process.env.VALKEY_PASSWORD || process.env.REDIS_PASSWORD || undefined,
  },
  jwt: {
    secret: process.env.JWT_SECRET,
    accessTtl: process.env.JWT_ACCESS_TTL ?? '15m',
    refreshSecret: process.env.JWT_REFRESH_SECRET,
    refreshTtl: process.env.JWT_REFRESH_TTL ?? '7d',
  },
  auth: {
    // Account lockout (FR #1) — authoritative in the DB (users.failed_login_attempts / locked_until).
    lockout: {
      maxAttempts: parseInt(process.env.AUTH_LOCKOUT_MAX_ATTEMPTS ?? '5', 10),
      // Seconds the account stays locked after maxAttempts is reached.
      durationSec: parseInt(process.env.AUTH_LOCKOUT_DURATION_SEC ?? '900', 10),
    },
    // Idle timeout (FR #1) — user_sessions.expires_at window, slid on each refresh.
    idleTimeoutSec: parseInt(process.env.AUTH_IDLE_TIMEOUT_SEC ?? '1800', 10),
    // "Remember me" session lifetime (default 30 days) — used when rememberMe=true at login.
    rememberMeSec: parseInt(process.env.AUTH_REMEMBER_ME_SEC ?? '2592000', 10),
    // `statuses.code` used when writing user_auth_logs rows.
    logStatusCode: process.env.AUTH_LOG_STATUS_CODE ?? 'ACTIVE',
  },
  // อีเมลแจ้งเตือน (SMTP) — ไม่ตั้ง SMTP_HOST = ปิดการส่งอีเมล (ยังแจ้งเตือนในระบบตามปกติ)
  mail: {
    host: process.env.SMTP_HOST || undefined,
    port: parseInt(process.env.SMTP_PORT ?? '587', 10),
    secure: (process.env.SMTP_SECURE ?? 'false') === 'true',
    user: process.env.SMTP_USER || undefined,
    pass: process.env.SMTP_PASS || undefined,
    from: process.env.MAIL_FROM ?? 'PEAK <no-reply@peak.local>',
  },
  notification: {
    // URL หน้าเว็บ (client) สำหรับลิงก์ในอีเมล
    appUrl: (process.env.APP_URL ?? 'http://localhost:3000').replace(
      /\/+$/,
      '',
    ),
    // เตือนผู้ประเมินที่ยังไม่ส่ง ก่อนครบกำหนดกี่ชั่วโมง
    reminderHours: parseInt(process.env.NOTIFY_REMINDER_HOURS ?? '24', 10),
  },
  throttle: {
    ttlSec: parseInt(process.env.THROTTLE_TTL_SEC ?? '60', 10),
    limit: parseInt(process.env.THROTTLE_LIMIT ?? '100', 10),
  },
});
