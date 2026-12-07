export type AuthSession = {
  userId: string;

  refreshTokenHash: string;

  createdAt: string;

  expiresAt: string;

  userAgent?: string;

  ip?: string;
};

export type CreateAuthSessionParams = {
  /**
   * Session ID được AuthService
   * tạo trước khi sign JWT.
   */
  sessionId: string;

  userId: string;

  refreshTokenHash: string;

  /**
   * TTL phải bằng lifetime
   * của refresh token ban đầu.
   */
  ttlSeconds: number;

  userAgent?: string;

  ip?: string;
};
