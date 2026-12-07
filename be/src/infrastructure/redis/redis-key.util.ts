export const redisKey = {
  authSession: (sessionId: string) => `auth:session:${sessionId}`,

  authSessionRefreshGrace: (sessionId: string) =>
    `auth:session-refresh-grace:${sessionId}`,

  authUserSessions: (userId: string) => `auth:user-sessions:${userId}`,

  passwordReset: (userId: string) => `auth:password-reset:user:${userId}`,

  passwordResetToken: (tokenHash: string) => `auth:password-reset:${tokenHash}`,

  userPasswordReset: (userId: string) => `auth:user-password-reset:${userId}`,

  rateLimitForgotEmail: (email: string) =>
    `auth:rate-limit:forgot-email:${email}`,

  rateLimitForgotIp: (ip: string) => `auth:rate-limit:forgot-ip:${ip}`,

  rateLimitLogin: (attemptHash: string) =>
    `auth:rate-limit:login:${attemptHash}`,

  rateLimitLoginIp: (ipHash: string) =>
    `auth:rate-limit:login:ip:${ipHash}`,

  rateLimitLoginRequestsIp: (ipHash: string) =>
    `auth:rate-limit:login:requests:ip:${ipHash}`,

  rateLimitGoogleLoginIp: (ipHash: string) =>
    `auth:rate-limit:google-login:ip:${ipHash}`,

  rateLimitRegisterIp: (ipHash: string) =>
    `auth:rate-limit:register:ip:${ipHash}`,

  rateLimitRegisterGlobal: () => 'auth:rate-limit:register:global',

  rateLimitGuestReviewIp: (ipHash: string) =>
    `product-review:guest:rate-limit:ip:${ipHash}`,

  rateLimitGuestReviewToken: (tokenHash: string) =>
    `product-review:guest:rate-limit:token:${tokenHash}`,

  rateLimitPublicProductCatalog: (ipHash: string) =>
    `catalog:rate-limit:products:ip:${ipHash}`,

  rateLimitGuestOrderIp: (ipHash: string) =>
    `orders:rate-limit:guest:ip:${ipHash}`,

  rateLimitChangePassword: (userId: string) =>
    `auth:rate-limit:change-password:${userId}`,

  rateLimitAvatarUpload: (userId: string) =>
    `auth:rate-limit:avatar-upload:${userId}`,

  emailVerify: (tokenId: string) => `auth:email-verify:${tokenId}`,

  userCart: (userId: string) => `cart:user:${userId}`,

  guestCart: (guestCartId: string) => `cart:guest:${guestCartId}`,

  cartImport: (migrationId: string) => `cart:local-import:${migrationId}`,
} as const;
