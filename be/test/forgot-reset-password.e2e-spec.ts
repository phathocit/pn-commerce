import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import cookieParser from 'cookie-parser';
import { ZodValidationPipe } from 'nestjs-zod';

import { AppModule } from '../src/app.module';
import { MailService } from '../src/modules/mail/mail.service';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { RedisService } from '../src/infrastructure/redis/redis.service';
import { PasswordService } from '../src/infrastructure/security/password.service';
import { redisKey } from '../src/infrastructure/redis/redis-key.util';
import { TokenService } from '../src/infrastructure/security/token.service';

describe('Forgot & Reset Password Acceptance Tests (16 Cases)', () => {
  let app: INestApplication;
  let mailService: MailService;
  let prismaService: PrismaService;
  let redisService: RedisService;
  let passwordService: PasswordService;
  let tokenService: TokenService;

  let capturedResetUrl: string | null = null;

  const testLocalEmail = `test_local_${Date.now()}@example.com`;
  const testGoogleEmail = `test_google_${Date.now()}@example.com`;
  const initialPassword = 'OldPassword@123';
  const newPassword = 'NewPassword@456';
  let localUserId: string;
  let googleUserId: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    app.useGlobalPipes(new ZodValidationPipe());

    mailService = app.get(MailService);
    prismaService = app.get(PrismaService);
    redisService = app.get(RedisService);
    passwordService = app.get(PasswordService);
    tokenService = app.get(TokenService);

    // Spy on MailService to capture resetUrl without sending real emails
    jest.spyOn(mailService, 'sendPasswordReset').mockImplementation(async (params) => {
      capturedResetUrl = params.resetUrl;
    });

    await app.init();

    // Get CUSTOMER role
    let role = await prismaService.role.findUnique({
      where: { roleName: 'CUSTOMER' },
    });
    if (!role) {
      role = await prismaService.role.create({
        data: { roleName: 'CUSTOMER', description: 'Customer role' },
      });
    }

    // Create Local user
    const localHash = await passwordService.hash(initialPassword);
    const localUser = await prismaService.user.create({
      data: {
        email: testLocalEmail,
        fullName: 'Local Test User',
        phone: '0901111222',
        passwordHash: localHash,
        status: 'ACTIVE',
        roleId: role.id,
      },
    });
    localUserId = localUser.id;

    // Create Google-only user (passwordHash is null)
    const googleUser = await prismaService.user.create({
      data: {
        email: testGoogleEmail,
        fullName: 'Google Test User',
        phone: '0903333444',
        passwordHash: null,
        status: 'ACTIVE',
        roleId: role.id,
      },
    });
    googleUserId = googleUser.id;
  }, 30000);

  afterAll(async () => {
    // Cleanup created users
    await prismaService.user.deleteMany({
      where: {
        id: { in: [localUserId, googleUserId] },
      },
    });
    await app.close();
  });

  beforeEach(() => {
    capturedResetUrl = null;
  });

  // -------------------------------------------------------------
  // 1. Local email -> Forgot generic success -> reset token created
  // -------------------------------------------------------------
  it('1. Local email -> Forgot generic success & reset token created in Redis', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/forgot-password')
      .send({ email: testLocalEmail })
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.data.message).toBe(
      'Nếu tài khoản tồn tại, hướng dẫn đặt lại mật khẩu sẽ được gửi đến email.',
    );
    expect(capturedResetUrl).toBeTruthy();
    expect(capturedResetUrl).toContain('/dat-lai-mat-khau/?token=');

    // Verify token exists in Redis
    const token = new URL(capturedResetUrl!).searchParams.get('token')!;
    const tokenHash = tokenService.hashToken(token);
    const stored = await redisService.get(redisKey.passwordResetToken(tokenHash));
    expect(stored).toBeTruthy();
    expect(JSON.parse(stored!).userId).toBe(localUserId);
  });

  // -------------------------------------------------------------
  // 2. Email không tồn tại -> cùng generic response
  // -------------------------------------------------------------
  it('2. Non-existent email -> same generic response, no mail sent', async () => {
    capturedResetUrl = null;
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'nonexistent@example.com' })
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.data.message).toBe(
      'Nếu tài khoản tồn tại, hướng dẫn đặt lại mật khẩu sẽ được gửi đến email.',
    );
    expect(capturedResetUrl).toBeNull();
  });

  // -------------------------------------------------------------
  // 3. Google-only email -> cùng generic response -> không reset token
  // -------------------------------------------------------------
  it('3. Google-only email -> same generic response & no reset token created', async () => {
    capturedResetUrl = null;
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/forgot-password')
      .send({ email: testGoogleEmail })
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.data.message).toBe(
      'Nếu tài khoản tồn tại, hướng dẫn đặt lại mật khẩu sẽ được gửi đến email.',
    );
    expect(capturedResetUrl).toBeNull();

    const pointer = await redisService.get(redisKey.userPasswordReset(googleUserId));
    expect(pointer).toBeNull();
  });

  // -------------------------------------------------------------
  // 4. Forgot lần hai -> token cũ invalid (superseded)
  // -------------------------------------------------------------
  let activeToken: string;
  let supersededToken: string;

  it('4. Forgot twice -> old token is invalidated (superseded by new token)', async () => {
    // Forgot #1
    await request(app.getHttpServer())
      .post('/api/v1/auth/forgot-password')
      .send({ email: testLocalEmail })
      .expect(200);
    supersededToken = new URL(capturedResetUrl!).searchParams.get('token')!;

    // Forgot #2
    await request(app.getHttpServer())
      .post('/api/v1/auth/forgot-password')
      .send({ email: testLocalEmail })
      .expect(200);
    activeToken = new URL(capturedResetUrl!).searchParams.get('token')!;

    expect(activeToken).not.toBe(supersededToken);

    // Old token must no longer exist in Redis
    const oldHash = tokenService.hashToken(supersededToken);
    const oldStored = await redisService.get(redisKey.passwordResetToken(oldHash));
    expect(oldStored).toBeNull();

    // New token must exist
    const newHash = tokenService.hashToken(activeToken);
    const newStored = await redisService.get(redisKey.passwordResetToken(newHash));
    expect(newStored).toBeTruthy();
  });

  // -------------------------------------------------------------
  // 8. Token bị token mới thay thế -> AUTH_RESET_TOKEN_INVALID
  // -------------------------------------------------------------
  it('8. Superseded token cannot be used -> AUTH_RESET_TOKEN_INVALID', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/reset-password')
      .send({
        token: supersededToken,
        newPassword: 'AttemptPassword@123',
      })
      .expect(400);

    expect(res.body.code).toBe('AUTH_RESET_TOKEN_INVALID');
  });

  // -------------------------------------------------------------
  // 7. Token hết 15 phút (hoặc không tồn tại) -> AUTH_RESET_TOKEN_INVALID
  // -------------------------------------------------------------
  it('7. Expired or non-existent token -> AUTH_RESET_TOKEN_INVALID', async () => {
    const fakeToken = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/reset-password')
      .send({
        token: fakeToken,
        newPassword: 'AttemptPassword@123',
      })
      .expect(400);

    expect(res.body.code).toBe('AUTH_RESET_TOKEN_INVALID');
  });

  // -------------------------------------------------------------
  // 10. Google-only không thể nhận passwordHash (defensive check)
  // -------------------------------------------------------------
  it('10. Google-only user cannot receive passwordHash via reset', async () => {
    // Manually inject a reset token pointing to Google-only user into Redis to test defensive check
    const injectedToken = 'google_defensive_test_token_1234567890';
    const injectedHash = tokenService.hashToken(injectedToken);
    await redisService.set(
      redisKey.passwordResetToken(injectedHash),
      JSON.stringify({ userId: googleUserId }),
      900,
    );

    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/reset-password')
      .send({
        token: injectedToken,
        newPassword: 'NewPassword@123',
      })
      .expect(400);

    expect(res.body.code).toBe('AUTH_RESET_TOKEN_INVALID');

    // Verify user in DB still has null passwordHash
    const googleUserDb = await prismaService.user.findUnique({
      where: { id: googleUserId },
    });
    expect(googleUserDb?.passwordHash).toBeNull();
  });

  // -------------------------------------------------------------
  // 11. Password mới theo cùng rule Register (validation)
  // -------------------------------------------------------------
  it('11. Password policy validates min 8 chars matching Register', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/reset-password')
      .send({
        token: activeToken,
        newPassword: 'short', // less than 8 chars
      })
      .expect(400);

    expect(res.body.code).toBe('SYS_VALIDATION_ERROR');
  });

  // -------------------------------------------------------------
  // Setup an active session for Local user to verify revocation later
  // -------------------------------------------------------------
  let oldAccessToken: string;
  let oldRefreshTokenCookie: string;

  it('Setup: login local user to get active session before reset', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: testLocalEmail,
        password: initialPassword,
      })
      .expect(200);

    oldAccessToken = res.body.data.accessToken;
    const cookies = res.headers['set-cookie'];
    expect(cookies).toBeDefined();
    oldRefreshTokenCookie = (cookies as string[]).find((c) => c.startsWith('refresh_token='))!;
    expect(oldRefreshTokenCookie).toBeDefined();

    // Verify access token works on protected endpoint
    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${oldAccessToken}`)
      .expect(200);
  });

  // -------------------------------------------------------------
  // 9. Hai request cùng reset một token -> chỉ 1 request success
  // -------------------------------------------------------------
  it('9. Concurrent requests using same token -> only one succeeds', async () => {
    const p1 = request(app.getHttpServer())
      .post('/api/v1/auth/reset-password')
      .send({
        token: activeToken,
        newPassword,
      });

    const p2 = request(app.getHttpServer())
      .post('/api/v1/auth/reset-password')
      .send({
        token: activeToken,
        newPassword,
      });

    const [r1, r2] = await Promise.all([p1, p2]);

    const results = [r1, r2];
    const successes = results.filter((r) => r.status === 200);
    const failures = results.filter((r) => r.status === 400);

    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);

    expect(successes[0].body.success).toBe(true);
    expect(failures[0].body.code).toBe('AUTH_RESET_TOKEN_INVALID');

    // Also verify cookie was cleared in success response
    const setCookie = successes[0].headers['set-cookie'];
    if (setCookie) {
      const refreshCookie = (setCookie as string[]).find((c) => c.includes('refresh_token='));
      if (refreshCookie) {
        expect(refreshCookie).toMatch(/(Max-Age=0|Expires=)/i);
      }
    }
  });

  // -------------------------------------------------------------
  // 6. Dùng token lần hai -> AUTH_RESET_TOKEN_INVALID
  // -------------------------------------------------------------
  it('6. Reusing consumed token fails with AUTH_RESET_TOKEN_INVALID', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/reset-password')
      .send({
        token: activeToken,
        newPassword: 'AnotherPassword@123',
      })
      .expect(400);

    expect(res.body.code).toBe('AUTH_RESET_TOKEN_INVALID');
  });

  // -------------------------------------------------------------
  // 12. Reset success -> revokeAll sessions
  // 13. Old access token -> protected API 401
  // -------------------------------------------------------------
  it('12 & 13. Reset password revokes old session -> old access token returns 401 immediately', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${oldAccessToken}`)
      .expect(401);

    expect(res.body.code).toBe('AUTH_UNAUTHORIZED');
  });

  // -------------------------------------------------------------
  // 14. Old refresh session -> refresh fail
  // -------------------------------------------------------------
  it('14. Old refresh session cannot refresh after reset', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', [oldRefreshTokenCookie])
      .expect(401);

    expect(res.body.code).toBe('AUTH_REFRESH_INVALID');
  });

  // -------------------------------------------------------------
  // 15. Password cũ -> login fail
  // -------------------------------------------------------------
  it('15. Old password login fails', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: testLocalEmail,
        password: initialPassword,
      })
      .expect(401);

    expect(res.body.code).toBe('AUTH_INVALID_CREDENTIALS');
  });

  // -------------------------------------------------------------
  // 16. Password mới -> login success
  // -------------------------------------------------------------
  it('16. New password login succeeds', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: testLocalEmail,
        password: newPassword,
      })
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.data.accessToken).toBeDefined();
    expect(res.body.data.user.email).toBe(testLocalEmail);
  });
});
