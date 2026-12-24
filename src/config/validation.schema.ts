import * as Joi from 'joi';

export const validationSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'test', 'uat', 'production')
    .default('development'),
  // เลือกชุดค่าใน app.setting.json
  APP_ENV: Joi.string()
    .valid('local', 'dev', 'uat', 'production')
    .default('local'),
  PORT: Joi.number().optional(),

  DATABASE_URL: Joi.string().required(),
  // Postgres schema to use (overrides ?schema= in DATABASE_URL), e.g. peak_test
  DB_SCHEMA: Joi.string()
    .pattern(/^[A-Za-z_][A-Za-z0-9_]*$/)
    .optional(),

  // Frontend origins ที่อนุญาตให้เรียก API (คั่นด้วย comma)
  CORS_ORIGINS: Joi.string().optional(),

  // Valkey (VALKEY_* primary, REDIS_* fallback)
  VALKEY_HOST: Joi.string().optional(),
  VALKEY_PORT: Joi.number().optional(),
  VALKEY_PASSWORD: Joi.string().allow('').optional(),
  REDIS_HOST: Joi.string().optional(),
  REDIS_PORT: Joi.number().optional(),
  REDIS_PASSWORD: Joi.string().allow('').optional(),

  JWT_SECRET: Joi.string().min(16).required(),
  JWT_ACCESS_TTL: Joi.string().optional(),
  JWT_REFRESH_SECRET: Joi.string().min(16).required(),
  JWT_REFRESH_TTL: Joi.string().optional(),

  AUTH_LOCKOUT_MAX_ATTEMPTS: Joi.number().optional(),
  AUTH_LOCKOUT_DURATION_SEC: Joi.number().optional(),
  AUTH_LOCKOUT_WINDOW_SEC: Joi.number().optional(),
  AUTH_IDLE_TIMEOUT_SEC: Joi.number().optional(),
  AUTH_REMEMBER_ME_SEC: Joi.number().optional(),

  THROTTLE_TTL_SEC: Joi.number().optional(),
  THROTTLE_LIMIT: Joi.number().optional(),

  // Application log / request log
  LOG_DIR: Joi.string().allow('').optional(),
  LOG_LEVEL: Joi.string()
    .valid('', 'fatal', 'error', 'warn', 'info', 'debug', 'trace')
    .optional(),

  SMTP_HOST: Joi.string().allow('').optional(),
  SMTP_PORT: Joi.number().optional(),
  SMTP_USER: Joi.string().allow('').optional(),
  SMTP_PASS: Joi.string().allow('').optional(),
  BREVO_API_KEY: Joi.string().allow('').optional(),
});
