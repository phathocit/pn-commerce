import { z } from 'zod';

export const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),

  AUTH_COOKIE_SECURE: z.enum(['true', 'false']).optional(),

  PORT: z.coerce.number().int().min(1).max(65535).default(3000),

  DATABASE_URL: z.string().min(1),

  FRONTEND_URL: z.string().min(1),
  CORS_ORIGINS: z.string().optional(),

  AI_PROVIDER: z.enum(['disabled', 'openrouter']).default('disabled'),
  OPENROUTER_API_KEY: z.string().optional(),
  OPENROUTER_MODEL: z.string().optional(),
  OPENROUTER_BASE_URL: z.url().default('https://openrouter.ai/api/v1'),

  REDIS_HOST: z.string().min(1),
  REDIS_PORT: z.coerce.number().min(1).max(65535),

  MINIO_ENDPOINT: z.string().min(1),
  MINIO_PORT: z.coerce.number().min(1).max(65535),
  MINIO_ACCESS_KEY: z.string().min(1),
  MINIO_SECRET_KEY: z.string().min(1),
  MINIO_USE_SSL: z.coerce.string().transform((value) => value === 'true'),
  MINIO_BUCKET: z.string().min(1),
  MINIO_PUBLIC_URL: z.url(),

  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_ACCESS_EXPIRES_IN_SECONDS: z.coerce.number().int().min(1).max(900),
  JWT_REFRESH_SECRET: z.string().min(32),
  JWT_REFRESH_EXPIRES_IN_SECONDS: z.coerce.number().int().min(1).max(604800),

  PASSWORD_RESET_EXPIRES_SECONDS: z.coerce
    .number()
    .int()
    .positive()
    .default(900),

  AUTH_REFRESH_GRACE_SECONDS: z.coerce.number().int().min(1).max(30),

  AUTH_REFRESH_GRACE_MAX_TOKENS: z.coerce.number().int().min(1).max(5),

  MAIL_HOST: z.string().min(1),
  MAIL_PORT: z.coerce.number().int().positive(),
  MAIL_SECURE: z.coerce.string().transform((value) => value === 'true'),
  MAIL_USER: z.string().min(1),
  MAIL_PASSWORD: z.string().min(1),
  MAIL_FROM: z.string().min(1),

  GOOGLE_CLIENT_ID: z.string().min(1),
  GOOGLE_CLIENT_CALLBACK_URL: z.url(),
  TELEGRAM_CONFIG_ENCRYPTION_KEY: z
    .string()
    .regex(/^[a-fA-F0-9]{64}$/)
    .optional(),

  VNPAY_TMN_CODE: z.string().min(1).optional(),
  VNPAY_HASH_SECRET: z.string().min(1).optional(),
  VNPAY_PAYMENT_URL: z.url().optional(),
  VNPAY_RETURN_URL: z.url().optional(),
  VNPAY_IPN_URL: z.url().optional(),
  META_GRAPH_API_VERSION: z.string().regex(/^v\d+\.0$/).default('v26.0'),
}).superRefine((env, context) => {
  if (env.NODE_ENV === 'production' && env.AUTH_COOKIE_SECURE === 'false') {
    context.addIssue({
      code: 'custom',
      path: ['AUTH_COOKIE_SECURE'],
      message: 'AUTH_COOKIE_SECURE không được false trong production.',
    });
  }
});

export type Env = z.infer<typeof envSchema>;

export function validateEnv(config: Record<string, unknown>): Env {
  const result = envSchema.safeParse(config);

  if (!result.success) {
    console.error('❌ Invalid environment variables:');

    console.error(z.treeifyError(result.error));

    throw new Error('Environment validation failed');
  }

  return result.data;
}
