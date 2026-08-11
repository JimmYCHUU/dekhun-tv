import * as Joi from 'joi';

/**
 * Boot-time environment validation.
 *
 * Several production incidents in this codebase were missing environment
 * variables that failed silently and late:
 *   - `FRONTEND_URL` absent → CORS allowlist silently fell back to localhost,
 *     blocking every request from the real domain.
 *   - `BACKEND_PUBLIC_URL` absent → uploaded media URLs were persisted as
 *     `http://localhost:4000/...`, corrupting rows rather than erroring.
 *
 * Validating here converts that whole class of problem into one loud failure
 * at startup, which a deploy can actually catch.
 */
export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'production', 'test')
    .default('development'),

  PORT: Joi.number().port().default(4000),

  // ── Datastores ──
  DATABASE_URL: Joi.string().uri({ scheme: ['postgres', 'postgresql'] }).required(),
  REDIS_URL: Joi.string().uri({ scheme: ['redis', 'rediss'] }).required(),
  MEILI_URL: Joi.string().uri().required(),
  MEILI_MASTER_KEY: Joi.string().allow('').optional(),

  // ── Auth ──
  JWT_SECRET: Joi.string()
    .min(32)
    .required()
    .messages({
      'string.min': 'JWT_SECRET must be at least 32 characters',
    })
    // A deployed instance must never run on the placeholder value that ships
    // in docker-compose.yml.
    .when('NODE_ENV', {
      is: 'production',
      then: Joi.string().invalid('changeme_in_prod', 'CHANGE_ME_USE_RANDOM_64_CHARS'),
    }),

  // ── Public URLs ──
  // Required in production; defaulted in development so `docker compose up`
  // still works with no .env file.
  FRONTEND_URL: Joi.string()
    .uri()
    .when('NODE_ENV', {
      is: 'production',
      then: Joi.required(),
      otherwise: Joi.string().uri().default('http://localhost:3000'),
    }),

  BACKEND_PUBLIC_URL: Joi.string()
    .uri()
    .when('NODE_ENV', {
      is: 'production',
      then: Joi.required(),
      otherwise: Joi.string().uri().default('http://localhost:4000'),
    }),

  // ── Optional integrations ──
  // Absent values degrade a feature rather than blocking boot.
  FIREBASE_SERVICE_ACCOUNT: Joi.string().allow('').optional(),
  R2_ACCOUNT_ID: Joi.string().allow('').optional(),
  R2_ACCESS_KEY_ID: Joi.string().allow('').optional(),
  R2_SECRET_ACCESS_KEY: Joi.string().allow('').optional(),
  R2_BUCKET_NAME: Joi.string().allow('').optional(),
  R2_PUBLIC_URL: Joi.string().allow('').optional(),
  TZ: Joi.string().default('Asia/Dhaka'),
}).unknown(true); // Allow unrelated vars (PATH, HOME, CI, …)
