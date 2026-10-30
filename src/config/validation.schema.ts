import * as Joi from 'joi';

export const validationSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'test', 'uat', 'production')
    .default('development'),
  PORT: Joi.number().default(5000),

  DATABASE_URL: Joi.string().required(),
  // Postgres schema to use (overrides ?schema= in DATABASE_URL), e.g. peak_test
  DB_SCHEMA: Joi.string()
    .pattern(/^[A-Za-z_][A-Za-z0-9_]*$/)
    .optional(),

  // Frontend origins ที่อนุญาตให้เรียก API (คั่นด้วย comma)
  CORS_ORIGINS: Joi.string().default('http://localhost:3000'),

  // Valkey (VALKEY_* primary, REDIS_* fallback)
  VALKEY_HOST: Joi.string().optional(),
  VALKEY_PORT: Joi.number().optional(),
  VALKEY_PASSWORD: Joi.string().allow('').optional(),
  REDIS_HOST: Joi.string().default('localhost'),
  REDIS_PORT: Joi.number().default(6379),
  REDIS_PASSWORD: Joi.string().allow('').optional(),

  JWT_SECRET: Joi.string().min(16).required(),
  JWT_ACCESS_TTL: Joi.string().default('15m'),
  JWT_REFRESH_SECRET: Joi.string().min(16).required(),
  JWT_REFRESH_TTL: Joi.string().default('7d'),

  AUTH_LOCKOUT_MAX_ATTEMPTS: Joi.number().default(5),
  AUTH_LOCKOUT_DURATION_SEC: Joi.number().default(900),
  AUTH_LOCKOUT_WINDOW_SEC: Joi.number().default(900),
  AUTH_IDLE_TIMEOUT_SEC: Joi.number().default(1800),
  AUTH_REMEMBER_ME_SEC: Joi.number().default(2592000),

  THROTTLE_TTL_SEC: Joi.number().default(60),
  THROTTLE_LIMIT: Joi.number().default(100),
});
