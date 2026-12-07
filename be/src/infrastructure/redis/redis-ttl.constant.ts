export const REDIS_TTL = {
  PASSWORD_RESET: 15 * 60,

  EMAIL_VERIFY: 24 * 60 * 60,

  PRODUCT_CACHE: 5 * 60,
} as const;
