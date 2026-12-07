import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomUUID } from 'node:crypto';

import { Env } from 'config/env.config';

import { PrismaService } from 'src/infrastructure/database/prisma.service';
import { PasswordService } from 'src/infrastructure/security/password.service';
import { TokenService } from 'src/infrastructure/security/token.service';
import { RedisService } from 'src/infrastructure/redis/redis.service';

import { redisKey } from 'src/infrastructure/redis/redis-key.util';

import {
  BadRequestAppException,
  ConflictAppException,
  ForbiddenAppException,
  InternalServerError,
  NotFoundAppException,
  PayloadTooLargeAppException,
  ServiceUnavailableAppException,
  TooManyRequestsAppException,
  UnauthorizedAppException,
} from 'src/common/exceptions/app.exception';

import sharp from 'sharp';
import { fileTypeFromBuffer } from 'file-type';

import { ErrorCode } from 'src/common/constants/error-code.constant';

import { RefreshTokenPayload } from 'src/infrastructure/security/responses/token-payload.schema';

import { Prisma, User } from 'generated/prisma/client';

import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { GoogleLoginDto } from './dto/google-login.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';

import {
  ForgotPasswordResponse,
  forgotPasswordResponseSchema,
  LoginResponse,
  loginResponseSchema,
  LogoutResponse,
  logoutResponseSchema,
  RefreshResponse,
  refreshResponseSchema,
  RegisterResponse,
  registerResponseSchema,
  ResetPasswordResponse,
  resetPasswordResponseSchema,
  ChangePasswordResponse,
  changePasswordResponseSchema,
} from './responses/auth-response';

import {
  ProfileResponse,
  profileResponseSchema,
} from './responses/auth-profile.response';

import { LoginContext } from './types/login-context.type';

import { generateSecureToken } from 'src/infrastructure/security/token.util';

import { MailService } from '../mail/mail.service';

import { StorageService } from '../storage/storage.service';

import { MAX_SIZE, StorageFolder } from '../storage/constants/storage-folder.enum';

import { AuthSessionService } from './service/auth-session.service';

import { GoogleAuthService } from './service/google-auth.service';

// ======================================================
// AUTH USER SELECT
// ======================================================

const authLoginUserSelect = {
  id: true,
  fullName: true,
  email: true,
  phone: true,
  status: true,
  deletedAt: true,
  avatar: true,

  role: {
    select: {
      roleName: true,
    },
  },
} satisfies Prisma.UserSelect;

type AuthLoginUser = Prisma.UserGetPayload<{
  select: typeof authLoginUserSelect;
}>;

// ======================================================
// AUTH SERVICE
// ======================================================

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prismaService: PrismaService,

    private readonly passwordService: PasswordService,

    private readonly tokenService: TokenService,

    private readonly authSessionService: AuthSessionService,

    private readonly redisService: RedisService,

    private readonly mailService: MailService,

    private readonly googleAuthService: GoogleAuthService,

    private readonly storageService: StorageService,

    private readonly configService: ConfigService<Env, true>,
  ) {}

  // ======================================================
  // REGISTER
  // ======================================================

  async register(dto: RegisterDto, ip: string): Promise<RegisterResponse> {
    const windowSeconds = 3600;
    const ipLimit = 10;
    const globalLimit = 1000;
    const ipHash = createHash('sha256').update(ip).digest('hex');
    const rateLimitScript = `
      local ipCount = redis.call('INCR', KEYS[1])
      if ipCount == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
      local ipTtl = redis.call('TTL', KEYS[1])
      if ipCount > tonumber(ARGV[2]) then return { ipCount, ipTtl, 0, 0 } end
      local globalCount = redis.call('INCR', KEYS[2])
      if globalCount == 1 then redis.call('EXPIRE', KEYS[2], ARGV[1]) end
      return { ipCount, ipTtl, globalCount, redis.call('TTL', KEYS[2]) }
    `;
    const [ipCount, ipTtl, globalCount, globalTtl] = (await this.redisService
      .getClient()
      .eval(
        rateLimitScript,
        2,
        redisKey.rateLimitRegisterIp(ipHash),
        redisKey.rateLimitRegisterGlobal(),
        String(windowSeconds),
        String(ipLimit),
      )) as [number, number, number, number];
    const retryAfter = Math.max(
      Number(ipCount) > ipLimit ? Number(ipTtl) : 0,
      Number(globalCount) > globalLimit ? Number(globalTtl) : 0,
    );
    if (retryAfter > 0) {
      throw new TooManyRequestsAppException(
        ErrorCode.SYS_TOO_MANY_REQUESTS,
        retryAfter,
      );
    }

    const email = this.normalizeEmail(dto.email);

    await this.ensureRegisterIdentityAvailable(email, dto.phone);

    const customerRole = await this.prismaService.role.findUnique({
      where: {
        roleName: 'CUSTOMER',
      },

      select: {
        id: true,
      },
    });

    if (!customerRole) {
      throw new NotFoundAppException(ErrorCode.AUTH_ROLE_NOT_FOUND);
    }

    const passwordHash = await this.passwordService.hash(dto.password);

    const user = await this.prismaService.user.create({
      data: {
        roleId: customerRole.id,

        fullName: dto.fullName.trim(),

        email,

        phone: dto.phone,

        passwordHash,

        status: 'ACTIVE',
      },

      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        status: true,
        createdAt: true,
      },
    });

    return registerResponseSchema.parse({
      ...user,

      createdAt: user.createdAt.toISOString(),
    });
  }

  // ======================================================
  // LOCAL LOGIN
  // ======================================================

  async login(
    dto: LoginDto,
    context: LoginContext,
  ): Promise<{
    response: LoginResponse;
    refreshToken: string;
  }> {
    const email = this.normalizeEmail(dto.email);
    const ipHash = createHash('sha256').update(context.ip).digest('hex');
    await this.reserveLoginAttempt(
      redisKey.rateLimitLoginRequestsIp(ipHash),
      120,
      60,
    );
    const loginAttemptKey = this.loginAttemptKey(email);
    const failedLoginIpKey = redisKey.rateLimitLoginIp(
      ipHash,
    );

    const user = await this.prismaService.user.findUnique({
      where: {
        email,
      },

      select: {
        ...authLoginUserSelect,

        passwordHash: true,
      },
    });

    if (!user || user.deletedAt !== null) {
      await this.reserveLoginAttempt(loginAttemptKey);
      await this.reserveLoginAttempt(failedLoginIpKey, 30);
      throw new UnauthorizedAppException(ErrorCode.AUTH_INVALID_CREDENTIALS);
    }

    /**
     * Google-only account:
     *
     * passwordHash = null
     */
    if (!user.passwordHash) {
      await this.reserveLoginAttempt(loginAttemptKey);
      await this.reserveLoginAttempt(failedLoginIpKey, 30);
      throw new UnauthorizedAppException(ErrorCode.AUTH_INVALID_CREDENTIALS);
    }

    const match = await this.passwordService.verify(
      user.passwordHash,
      dto.password,
    );

    if (!match) {
      await this.reserveLoginAttempt(loginAttemptKey);
      await this.reserveLoginAttempt(failedLoginIpKey, 30);
      throw new UnauthorizedAppException(ErrorCode.AUTH_INVALID_CREDENTIALS);
    }

    if (user.status !== 'ACTIVE') {
      throw new ForbiddenAppException(ErrorCode.USER_ACCOUNT_INACTIVE);
    }

    await this.redisService.del(loginAttemptKey);
    return this.createAuthenticatedSession(user, context);
  }

  private async reserveLoginAttempt(
    key: string,
    limit = 5,
    windowSeconds = 900,
  ): Promise<void> {
    const script = `
      local count = redis.call('INCR', KEYS[1])
      if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
      local ttl = redis.call('TTL', KEYS[1])
      return { count, ttl }
    `;
    const [attempts, ttl] = (await this.redisService
      .getClient()
      .eval(script, 1, key, String(windowSeconds))) as [number, number];
    if (Number(attempts) <= limit) return;

    throw new TooManyRequestsAppException(
      ErrorCode.SYS_TOO_MANY_REQUESTS,
      Math.max(1, Number(ttl)),
    );
  }

  // ======================================================
  // GOOGLE LOGIN
  // ======================================================

  async googleLogin(
    dto: GoogleLoginDto,
    context: LoginContext,
  ): Promise<{
    response: LoginResponse;
    refreshToken: string;
  }> {
    const ipHash = createHash('sha256').update(context.ip).digest('hex');
    const [attempts, ttl] = (await this.redisService.getClient().eval(
      `local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end; return {n, redis.call('TTL', KEYS[1])}`,
      1,
      redisKey.rateLimitGoogleLoginIp(ipHash),
      '60',
    )) as [number, number];
    if (Number(attempts) > 30)
      throw new TooManyRequestsAppException(ErrorCode.SYS_TOO_MANY_REQUESTS, Math.max(1, Number(ttl)));

    /**
     * GoogleAuthService đảm bảo:
     *
     * - ID Token hợp lệ
     * - audience đúng GOOGLE_CLIENT_ID
     * - có Google sub
     * - có email
     * - email_verified = true
     */
    const googleIdentity = await this.googleAuthService.verifyIdToken(
      dto.idToken,
    );

    // ====================================================
    // 1. Tìm Google identity bằng:
    //
    // provider + Google sub
    // ====================================================

    const existingIdentity = await this.prismaService.userIdentity.findUnique({
      where: {
        provider_providerAccountId: {
          provider: 'GOOGLE',

          providerAccountId: googleIdentity.providerAccountId,
        },
      },

      select: {
        user: {
          select: authLoginUserSelect,
        },
      },
    });

    let user: AuthLoginUser;

    // ====================================================
    // 2. Identity đã tồn tại
    // ====================================================

    if (existingIdentity) {
      user = existingIdentity.user;
    } else {
      // ==================================================
      // 3. Chưa có Google identity
      // ==================================================

      const existingUser = await this.prismaService.user.findUnique({
        where: {
          email: googleIdentity.email,
        },

        select: {
          id: true,
        },
      });

      /**
       * Có User cùng email.
       *
       * Không tự động link Google chỉ vì
       * email giống nhau.
       */
      if (existingUser) {
        throw new ConflictAppException(ErrorCode.AUTH_USE_LOCAL_LOGIN);
      }

      const customerRole = await this.prismaService.role.findUnique({
        where: {
          roleName: 'CUSTOMER',
        },

        select: {
          id: true,
        },
      });

      if (!customerRole) {
        throw new NotFoundAppException(ErrorCode.AUTH_ROLE_NOT_FOUND);
      }

      // ==================================================
      // 4. Tạo User + UserIdentity trong transaction
      // ==================================================

      user = await this.prismaService.$transaction(async (tx) => {
        return tx.user.create({
          data: {
            roleId: customerRole.id,

            fullName: googleIdentity.fullName ?? googleIdentity.email,

            email: googleIdentity.email,

            /**
             * Google-only account.
             */
            passwordHash: null,

            /**
             * GoogleAuthService đã verify:
             *
             * email_verified = true
             */
            emailVerifiedAt: new Date(),

            status: 'ACTIVE',

            identities: {
              create: {
                provider: 'GOOGLE',

                providerAccountId: googleIdentity.providerAccountId,

                providerEmail: googleIdentity.email,
              },
            },
          },

          select: authLoginUserSelect,
        });
      });
    }

    // ====================================================
    // 5. Account state
    // ====================================================

    if (user.deletedAt !== null || user.status !== 'ACTIVE') {
      throw new ForbiddenAppException(ErrorCode.USER_ACCOUNT_INACTIVE);
    }

    // ====================================================
    // 6. Local + Google dùng chung session pipeline
    // ====================================================

    return this.createAuthenticatedSession(user, context);
  }

  // ======================================================
  // REFRESH
  // ======================================================

  async refresh(refreshToken: string): Promise<{
    response: RefreshResponse;
    refreshToken: string;
    refreshExpiresIn: number;
  }> {
    // ==========================================
    // 1. Verify Refresh JWT
    // ==========================================

    let payload: RefreshTokenPayload;

    try {
      payload = await this.tokenService.verifyRefreshToken(refreshToken);
    } catch {
      throw new UnauthorizedAppException(ErrorCode.AUTH_REFRESH_INVALID);
    }

    // ==========================================
    // 2. Redis Session
    // ==========================================

    const session = await this.authSessionService.get(payload.sid);

    if (!session) {
      throw new UnauthorizedAppException(ErrorCode.AUTH_REFRESH_INVALID);
    }

    // ==========================================
    // 3. JWT user phải khớp Session
    // ==========================================

    if (session.userId !== payload.sub) {
      throw new UnauthorizedAppException(ErrorCode.AUTH_REFRESH_INVALID);
    }

    // ==========================================
    // 4. Absolute Session TTL
    // ==========================================

    const remainingTtl = await this.authSessionService.ttl(payload.sid);

    if (remainingTtl <= 0) {
      throw new UnauthorizedAppException(ErrorCode.AUTH_REFRESH_INVALID);
    }

    // ==========================================
    // 5. Reload User + Role
    // ==========================================

    const user = await this.prismaService.user.findUnique({
      where: {
        id: session.userId,
      },

      select: {
        id: true,

        email: true,

        fullName: true,

        avatar: true,

        status: true,

        deletedAt: true,

        role: {
          select: {
            roleName: true,
          },
        },
      },
    });

    if (!user || user.deletedAt !== null || user.status !== 'ACTIVE') {
      throw new UnauthorizedAppException(ErrorCode.AUTH_REFRESH_INVALID);
    }

    // ==========================================
    // 6. Tạo token candidate mới
    // ==========================================

    const {
      accessToken,

      refreshToken: newRefreshToken,
    } = await this.tokenService.createTokenPair({
      userId: user.id,

      role: user.role.roleName,

      sessionId: payload.sid,

      /**
       * Quan trọng:
       *
       * refresh token mới chỉ sống bằng
       * TTL còn lại của session.
       */
      refreshExpiresInSeconds: remainingTtl,
    });

    const incomingTokenHash = this.tokenService.hashToken(refreshToken);

    const newRefreshTokenHash = this.tokenService.hashToken(newRefreshToken);

    // ==========================================
    // 7. Atomic Rotation + Grace Window
    // ==========================================

    const rotationResult = await this.authSessionService.rotateRefreshTokenHash(
      payload.sid,
      incomingTokenHash,
      newRefreshTokenHash,
    );

    if (rotationResult === 'INVALID') {
      throw new UnauthorizedAppException(ErrorCode.AUTH_REFRESH_INVALID);
    }

    // ==========================================
    // 8. Response
    // ==========================================

    const accessExpiresInSeconds = this.configService.getOrThrow(
      'JWT_ACCESS_EXPIRES_IN_SECONDS',
      {
        infer: true,
      },
    );

    return {
      response: refreshResponseSchema.parse({
        accessToken,

        expiresIn: accessExpiresInSeconds,

        user: {
          id: user.id,

          email: user.email,

          fullName: user.fullName,

          role: user.role.roleName,

          avatar: user.avatar,
        },
      }),

      refreshToken: newRefreshToken,

      refreshExpiresIn: remainingTtl,
    };
  }

  // ======================================================
  // LOGOUT
  // ======================================================

  async logout(refreshToken: string | null): Promise<LogoutResponse> {
    /**
     * Logout idempotent:
     *
     * không có refresh token
     * vẫn trả success.
     */
    if (!refreshToken) {
      return this.createLogoutResponse();
    }

    let payload: RefreshTokenPayload;

    try {
      payload = await this.tokenService.verifyRefreshToken(refreshToken);
    } catch {
      return this.createLogoutResponse();
    }

    const session = await this.authSessionService.get(payload.sid);

    if (!session) {
      return this.createLogoutResponse();
    }

    if (session.userId !== payload.sub) {
      return this.createLogoutResponse();
    }

    await this.authSessionService.revoke(session.userId, payload.sid);

    return this.createLogoutResponse();
  }

  // ======================================================
  // PROFILE
  // ======================================================

  async getProfile(userId: string): Promise<ProfileResponse> {
    const user = await this.prismaService.user.findUnique({
      where: {
        id: userId,
      },

      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        dateOfBirth: true,
        avatar: true,
        status: true,
        deletedAt: true,
        passwordHash: true,

        role: {
          select: {
            roleName: true,
          },
        },

        identities: {
          select: {
            provider: true,
          },
        },
      },
    });

    if (!user || user.deletedAt !== null || user.status !== 'ACTIVE') {
      throw new UnauthorizedAppException(ErrorCode.AUTH_UNAUTHORIZED);
    }

    const authMethod = this.resolveAuthMethod(user);

    return profileResponseSchema.parse({
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      phone: user.phone,
      dateOfBirth: this.serializeDateOnly(user.dateOfBirth),
      role: user.role.roleName,
      avatar: user.avatar
        ? user.avatar.startsWith('http')
          ? user.avatar
          : this.storageService.getPublicUrl(user.avatar)
        : null,
      authMethod,
    });
  }

  private resolveAuthMethod(user: {
    id: string;
    passwordHash: string | null;
    identities: { provider: string }[];
  }): 'LOCAL' | 'GOOGLE' {
    const hasLocal = user.passwordHash !== null;
    const hasGoogle = user.identities.some(
      (identity) => identity.provider === 'GOOGLE',
    );

    if (hasLocal && !hasGoogle) {
      return 'LOCAL';
    }

    if (!hasLocal && hasGoogle) {
      return 'GOOGLE';
    }

    this.logger.error(
      `[CRITICAL] Invariant violation: User ${user.id} has invalid provider state (hasLocal=${hasLocal}, hasGoogle=${hasGoogle})`,
    );
    throw new InternalServerError(ErrorCode.SYS_INTERNAL_ERROR);
  }

  // ======================================================
  // ======================================================
  // FORGOT PASSWORD
  // ======================================================

  private async checkForgotPasswordRateLimit(
    normalizedEmail: string,
    ip: string,
  ): Promise<void> {
    const windowSeconds = 900;
    const client = this.redisService.getClient();

    const rateLimitScript = `
      local count = redis.call('INCR', KEYS[1])
      if count == 1 then
        redis.call('EXPIRE', KEYS[1], ARGV[1])
      end
      local ttl = redis.call('TTL', KEYS[1])
      return { count, ttl }
    `;

    // 1. Theo IP: tối đa 10 request / 15 phút
    const ipKey = redisKey.rateLimitForgotIp(
      createHash('sha256').update(ip).digest('hex'),
    );
    const ipResult = (await client.eval(
      rateLimitScript,
      1,
      ipKey,
      windowSeconds.toString(),
    )) as [number, number];

    const ipCount = Number(ipResult[0]);
    const ipTtl = Math.max(1, Number(ipResult[1]));

    if (ipCount > 10) {
      throw new TooManyRequestsAppException(
        ErrorCode.SYS_TOO_MANY_REQUESTS,
        ipTtl,
      );
    }

    // 2. Theo normalized email: tối đa 3 request / 15 phút
    const emailKey = redisKey.rateLimitForgotEmail(
      createHash('sha256').update(normalizedEmail).digest('hex'),
    );
    const emailResult = (await client.eval(
      rateLimitScript,
      1,
      emailKey,
      windowSeconds.toString(),
    )) as [number, number];

    const emailCount = Number(emailResult[0]);
    const emailTtl = Math.max(1, Number(emailResult[1]));

    if (emailCount > 3) {
      throw new TooManyRequestsAppException(
        ErrorCode.SYS_TOO_MANY_REQUESTS,
        emailTtl,
      );
    }
  }

  async forgotPassword(
    dto: ForgotPasswordDto,
    ip: string = 'unknown',
  ): Promise<ForgotPasswordResponse> {
    const email = this.normalizeEmail(dto.email);

    // Rate limit baseline áp dụng cho mọi request trước khi truy vấn DB
    await this.checkForgotPasswordRateLimit(email, ip);

    const user = await this.prismaService.user.findFirst({
      where: {
        email,
      },
      select: {
        id: true,
        email: true,
        passwordHash: true,
        status: true,
        deletedAt: true,
      },
    });

    /**
     * Generic response chống account enumeration:
     * - Email không tồn tại -> generic success
     * - Google-only (passwordHash === null) -> generic success, KHÔNG tạo reset token, KHÔNG gửi email
     * - Account không active hoặc đã bị xóa -> generic success
     */
    if (
      !user ||
      user.deletedAt !== null ||
      user.status !== 'ACTIVE' ||
      user.passwordHash === null
    ) {
      return this.createForgotPasswordResponse();
    }

    const rawToken = generateSecureToken();
    const tokenHash = this.tokenService.hashToken(rawToken);

    const expiresIn =
      this.configService.get('PASSWORD_RESET_EXPIRES_SECONDS', {
        infer: true,
      }) ?? 900;

    /**
     * Mỗi user chỉ có 1 reset token active tại một thời điểm:
     * Lua script atomic để xóa token cũ (nếu có), lưu token mới và cập nhật user pointer.
     */
    const client = this.redisService.getClient();
    const userPointerKey = redisKey.userPasswordReset(user.id);
    const tokenKey = redisKey.passwordResetToken(tokenHash);
    const tokenValue = JSON.stringify({ userId: user.id });

    const singleTokenScript = `
      local oldTokenHash = redis.call('GET', KEYS[1])
      if oldTokenHash and oldTokenHash ~= '' then
        redis.call('DEL', 'auth:password-reset:' .. oldTokenHash)
      end
      redis.call('SET', KEYS[2], ARGV[2], 'EX', ARGV[3])
      redis.call('SET', KEYS[1], ARGV[1], 'EX', ARGV[3])
      return 1
    `;

    await client.eval(
      singleTokenScript,
      2,
      userPointerKey,
      tokenKey,
      tokenHash,
      tokenValue,
      expiresIn.toString(),
    );

    const frontendUrl = this.configService.getOrThrow('FRONTEND_URL', {
      infer: true,
    });

    const resetUrl = `${frontendUrl.replace(/\/$/, '')}/dat-lai-mat-khau/?token=${encodeURIComponent(rawToken)}`;

    try {
      await this.mailService.sendPasswordReset({
        email: user.email,
        resetUrl,
      });
    } catch {
      // Không để mail send failure làm lộ sự tồn tại của account
      this.logger.error('Failed to send password reset email');
    }

    return this.createForgotPasswordResponse();
  }

  // ======================================================
  // RESET PASSWORD
  // ======================================================

  async resetPassword(dto: ResetPasswordDto): Promise<ResetPasswordResponse> {
    const incomingTokenHash = this.tokenService.hashToken(dto.token);
    const tokenKey = redisKey.passwordResetToken(incomingTokenHash);
    const client = this.redisService.getClient();

    /**
     * Token phải là One-time use:
     * Claim / consume token atomically bằng Lua script (GETDEL equivalent).
     * Hai request cùng gửi token: chỉ 1 request claim thành công, request sau trả nil -> AUTH_RESET_TOKEN_INVALID.
     */
    const claimScript = `
      local val = redis.call('GET', KEYS[1])
      if val then
        redis.call('DEL', KEYS[1])
        return val
      end
      return nil
    `;

    const rawVal = (await client.eval(claimScript, 1, tokenKey)) as
      string | null;

    if (!rawVal) {
      throw this.invalidResetToken();
    }

    let parsedData: { userId?: string };
    try {
      parsedData = JSON.parse(rawVal);
    } catch {
      throw this.invalidResetToken();
    }

    if (!parsedData || !parsedData.userId) {
      throw this.invalidResetToken();
    }

    const userId = parsedData.userId;

    // Dọn dẹp pointer nếu pointer vẫn trỏ tới tokenHash này
    const userPointerKey = redisKey.userPasswordReset(userId);
    const currentPointer = await this.redisService.get(userPointerKey);
    if (currentPointer === incomingTokenHash) {
      await this.redisService.del(userPointerKey);
    }

    const user = await this.prismaService.user.findUnique({
      where: {
        id: userId,
      },
      select: {
        id: true,
        email: true,
        status: true,
        deletedAt: true,
        passwordHash: true,
      },
    });

    /**
     * Defensive check:
     * Nếu user không tồn tại, bị khóa/xóa, hoặc là Google-only account (passwordHash === null),
     * tuyệt đối không cấp passwordHash, throw AUTH_RESET_TOKEN_INVALID.
     */
    if (
      !user ||
      user.deletedAt !== null ||
      user.status !== 'ACTIVE' ||
      user.passwordHash === null
    ) {
      throw this.invalidResetToken();
    }

    const passwordHash = await this.passwordService.hash(dto.newPassword);

    await this.prismaService.user.update({
      where: {
        id: user.id,
      },
      data: {
        passwordHash,
        passwordChangedAt: new Date(),
      },
      select: {
        id: true,
      },
    });

    await this.redisService
      .del(this.loginAttemptKey(user.email))
      .catch(() => undefined);

    /**
     * Reset password thành công bắt buộc revoke toàn bộ session cũ:
     * Xóa auth:session:{sid}, auth:session-refresh-grace:{sid}, auth:user-sessions:{userId}.
     */
    await this.authSessionService.revokeAll(user.id);

    return resetPasswordResponseSchema.parse({
      message: 'Đặt lại mật khẩu thành công. Vui lòng đăng nhập lại.',
    });
  }

  // ======================================================
  // CHANGE PASSWORD
  // ======================================================

  async changePassword(
    userId: string,
    dto: ChangePasswordDto,
  ): Promise<ChangePasswordResponse> {
    const rateLimitKey = redisKey.rateLimitChangePassword(userId);

    // 1. Kiểm tra rate limit baseline trước: tối đa 5 lần sai / 15 phút
    const currentAttempts = await this.redisService.get(rateLimitKey);
    if (currentAttempts && Number(currentAttempts) >= 5) {
      const ttl = await this.redisService.ttl(rateLimitKey);
      throw new TooManyRequestsAppException(
        ErrorCode.SYS_TOO_MANY_REQUESTS,
        Math.max(1, ttl),
      );
    }

    // 2. Load authoritative user
    const user = await this.prismaService.user.findUnique({
      where: {
        id: userId,
      },
      select: {
        id: true,
        email: true,
        status: true,
        deletedAt: true,
        passwordHash: true,
      },
    });

    if (!user || user.deletedAt !== null) {
      throw new NotFoundAppException(ErrorCode.USER_NOT_FOUND);
    }

    if (user.status !== 'ACTIVE') {
      throw new UnauthorizedAppException(ErrorCode.USER_ACCOUNT_INACTIVE);
    }

    // 3. Provider separation: Chỉ Local account (passwordHash != null) được đổi mật khẩu
    // Google-only account (passwordHash === null) -> AUTH_PASSWORD_CHANGE_NOT_AVAILABLE
    if (user.passwordHash === null) {
      throw new BadRequestAppException(
        ErrorCode.AUTH_PASSWORD_CHANGE_NOT_AVAILABLE,
      );
    }

    // 4. Verify currentPassword bằng Argon2
    const isCurrentPasswordValid = await this.passwordService.verify(
      user.passwordHash,
      dto.currentPassword,
    );

    if (!isCurrentPasswordValid) {
      // Ghi nhận lần thử sai vào Redis rate limit: 15 phút window
      const windowSeconds = 900;
      const client = this.redisService.getClient();
      const rateLimitScript = `
        local count = redis.call('INCR', KEYS[1])
        if count == 1 then
          redis.call('EXPIRE', KEYS[1], ARGV[1])
        end
        local ttl = redis.call('TTL', KEYS[1])
        return { count, ttl }
      `;

      const result = (await client.eval(
        rateLimitScript,
        1,
        rateLimitKey,
        windowSeconds.toString(),
      )) as [number, number];

      const count = Number(result[0]);
      const ttl = Math.max(1, Number(result[1]));

      if (count > 5) {
        throw new TooManyRequestsAppException(
          ErrorCode.SYS_TOO_MANY_REQUESTS,
          ttl,
        );
      }

      throw new BadRequestAppException(
        ErrorCode.AUTH_CURRENT_PASSWORD_INVALID,
      );
    }

    // 5. Ensure newPassword != currentPassword (kiểm tra chuỗi & verify hash)
    const isSamePassword =
      dto.currentPassword === dto.newPassword ||
      (await this.passwordService.verify(user.passwordHash, dto.newPassword));

    if (isSamePassword) {
      throw new BadRequestAppException(
        ErrorCode.AUTH_NEW_PASSWORD_SAME_AS_CURRENT,
      );
    }

    // 6. Hash newPassword bằng Argon2
    const newPasswordHash = await this.passwordService.hash(dto.newPassword);

    // 7. Update User.passwordHash và passwordChangedAt
    await this.prismaService.user.update({
      where: {
        id: user.id,
      },
      data: {
        passwordHash: newPasswordHash,
        passwordChangedAt: new Date(),
      },
      select: {
        id: true,
      },
    });

    // Reset rate limit key sau khi đổi mật khẩu thành công
    await this.redisService
      .del(rateLimitKey, this.loginAttemptKey(user.email))
      .catch(() => undefined);

    // 8. Session Revocation: revokeAll(userId)
    // Security-critical failure rule: Nếu Redis revokeAll fail sau khi DB đã update password
    // -> KHÔNG return success, trả HTTP 503 / 5xx và ghi structured CRITICAL log.
    try {
      await this.authSessionService.revokeAll(user.id);
    } catch (error) {
      this.logger.error(
        `[CRITICAL] Password updated for user ${user.id} but session revocation failed!`,
        error instanceof Error ? error.stack : String(error),
      );
      throw new ServiceUnavailableAppException(ErrorCode.SYS_INTERNAL_ERROR);
    }

    return changePasswordResponseSchema.parse({
      message: 'Đổi mật khẩu thành công. Vui lòng đăng nhập lại bằng mật khẩu mới.',
    });
  }

  // ======================================================
  // UPDATE PROFILE
  // ======================================================

  async updateProfile(
    userId: string,
    dto: UpdateProfileDto,
  ): Promise<ProfileResponse> {
    const existing = await this.prismaService.user.findUnique({
      where: {
        id: userId,
      },

      select: {
        id: true,
        status: true,
        deletedAt: true,
      },
    });

    if (!existing || existing.deletedAt !== null || existing.status !== 'ACTIVE') {
      throw new UnauthorizedAppException(ErrorCode.AUTH_UNAUTHORIZED);
    }

    if (dto.phone !== undefined && dto.phone !== null) {
      const normalizedPhone = dto.phone.trim();
      const conflictUser = await this.prismaService.user.findFirst({
        where: {
          phone: normalizedPhone,
          id: {
            not: userId,
          },
          deletedAt: null,
        },
        select: {
          id: true,
        },
      });

      if (conflictUser) {
        throw new ConflictAppException(ErrorCode.PROFILE_PHONE_ALREADY_IN_USE);
      }
    }

    const dateOfBirth =
      dto.dateOfBirth === undefined
        ? undefined
        : dto.dateOfBirth === null
          ? null
          : this.parseDateOnly(dto.dateOfBirth);

    const phone =
      dto.phone === undefined
        ? undefined
        : dto.phone === null
          ? null
          : dto.phone.trim();

    const fullName =
      dto.fullName === undefined
        ? undefined
        : dto.fullName.trim();

    await this.prismaService.user.update({
      where: {
        id: userId,
      },

      data: {
        ...(fullName !== undefined && { fullName }),
        ...(phone !== undefined && { phone }),
        ...(dateOfBirth !== undefined && { dateOfBirth }),
      },
    });

    return this.getProfile(userId);
  }

  // ======================================================
  // AVATAR MANAGEMENT
  // ======================================================

  async uploadAvatar(
    userId: string,
    file?: Express.Multer.File,
  ): Promise<ProfileResponse> {
    // 1. Rate limit: 10 uploads / 1 giờ / user
    await this.checkAvatarUploadRateLimit(userId);

    // 2. Validate file presence
    if (!file || !file.buffer) {
      throw new BadRequestAppException(ErrorCode.STORAGE_FILE_REQUIRED);
    }

    // 3. Validate size <= 5 MiB
    if (file.size > MAX_SIZE) {
      throw new PayloadTooLargeAppException(ErrorCode.STORAGE_FILE_TOO_LARGE);
    }

    // 4. Validate MIME bằng file-type từ buffer
    const detected = await fileTypeFromBuffer(file.buffer);
    if (
      !detected ||
      !['image/jpeg', 'image/png', 'image/webp'].includes(detected.mime)
    ) {
      throw new BadRequestAppException(ErrorCode.STORAGE_INVALID_TYPE);
    }

    // 5. Decode ảnh thật bằng sharp & validate dimensions <= 6000x6000
    let metadata: sharp.Metadata;
    try {
      metadata = await sharp(file.buffer).metadata();
    } catch {
      throw new BadRequestAppException(ErrorCode.STORAGE_INVALID_TYPE);
    }

    if (
      !metadata.width ||
      !metadata.height ||
      metadata.width > 6000 ||
      metadata.height > 6000
    ) {
      throw new BadRequestAppException(ErrorCode.STORAGE_INVALID_TYPE);
    }

    // 6. Xử lý ảnh: auto-orient, crop center square, resize 512x512, WebP q82, strip EXIF
    let processedBuffer: Buffer;
    try {
      processedBuffer = await sharp(file.buffer)
        .rotate()
        .resize(512, 512, {
          fit: 'cover',
          position: 'center',
        })
        .webp({ quality: 82 })
        .toBuffer();
    } catch {
      throw new BadRequestAppException(ErrorCode.STORAGE_INVALID_TYPE);
    }

    // 7. Lấy user hiện tại để biết avatarStorageKey cũ
    const user = await this.prismaService.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        status: true,
        deletedAt: true,
        avatarStorageKey: true,
      },
    });

    if (!user || user.deletedAt !== null || user.status !== 'ACTIVE') {
      throw new UnauthorizedAppException(ErrorCode.AUTH_UNAUTHORIZED);
    }

    const oldStorageKey = user.avatarStorageKey;

    // 8. Upload lên MinIO: users/{userId}/avatars/{uuid}.webp
    const { objectKey, publicUrl } = await this.storageService.uploadAvatar(
      userId,
      processedBuffer,
    );

    // 9. Cập nhật DB
    try {
      await this.prismaService.user.update({
        where: { id: userId },
        data: {
          avatar: publicUrl,
          avatarStorageKey: objectKey,
        },
      });
    } catch (dbError) {
      // Rollback new MinIO object nếu DB update thất bại
      await this.storageService.removeObject(objectKey).catch(() => undefined);
      throw dbError;
    }

    // 10. Best-effort xóa old owned MinIO object
    if (oldStorageKey && oldStorageKey !== objectKey) {
      this.storageService.removeObject(oldStorageKey).catch((cleanupError) => {
        this.logger.warn(
          `Failed to delete old avatar ${oldStorageKey} for user ${userId}: ${cleanupError}`,
        );
      });
    }

    return this.getProfile(userId);
  }

  async deleteAvatar(userId: string): Promise<ProfileResponse> {
    const user = await this.prismaService.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        status: true,
        deletedAt: true,
        avatarStorageKey: true,
      },
    });

    if (!user || user.deletedAt !== null || user.status !== 'ACTIVE') {
      throw new UnauthorizedAppException(ErrorCode.AUTH_UNAUTHORIZED);
    }

    const oldStorageKey = user.avatarStorageKey;

    await this.prismaService.user.update({
      where: { id: userId },
      data: {
        avatar: null,
        avatarStorageKey: null,
      },
    });

    if (oldStorageKey) {
      this.storageService.removeObject(oldStorageKey).catch((cleanupError) => {
        this.logger.warn(
          `Failed to delete avatar ${oldStorageKey} for user ${userId}: ${cleanupError}`,
        );
      });
    }

    return this.getProfile(userId);
  }

  private async checkAvatarUploadRateLimit(userId: string): Promise<void> {
    const windowSeconds = 3600;
    const client = this.redisService.getClient();
    const key = redisKey.rateLimitAvatarUpload(userId);

    const rateLimitScript = `
      local count = redis.call('INCR', KEYS[1])
      if count == 1 then
        redis.call('EXPIRE', KEYS[1], ARGV[1])
      end
      local ttl = redis.call('TTL', KEYS[1])
      return { count, ttl }
    `;

    const result = (await client.eval(
      rateLimitScript,
      1,
      key,
      windowSeconds.toString(),
    )) as [number, number];

    const count = Number(result[0]);
    const ttl = Math.max(1, Number(result[1]));

    if (count > 10) {
      throw new TooManyRequestsAppException(
        ErrorCode.SYS_TOO_MANY_REQUESTS,
        ttl,
      );
    }
  }

  // ======================================================
  // AUTHENTICATED SESSION
  // ======================================================

  private async createAuthenticatedSession(
    user: AuthLoginUser,
    context: LoginContext,
  ): Promise<{
    response: LoginResponse;
    refreshToken: string;
  }> {
    const refreshExpiresInSeconds = this.configService.getOrThrow(
      'JWT_REFRESH_EXPIRES_IN_SECONDS',
      {
        infer: true,
      },
    );

    const accessExpiresInSeconds = this.configService.getOrThrow(
      'JWT_ACCESS_EXPIRES_IN_SECONDS',
      {
        infer: true,
      },
    );

    /**
     * sessionId phải được tạo trước JWT
     * vì JWT chứa sid.
     */
    const sessionId = randomUUID();

    const { accessToken, refreshToken } =
      await this.tokenService.createTokenPair({
        userId: user.id,

        role: user.role.roleName,

        sessionId,

        refreshExpiresInSeconds,
      });

    /**
     * Không lưu raw refresh token.
     */
    const refreshTokenHash = this.tokenService.hashToken(refreshToken);

    await this.authSessionService.create({
      sessionId,

      userId: user.id,

      refreshTokenHash,

      ttlSeconds: refreshExpiresInSeconds,

      userAgent: context.device,

      ip: context.ip,
    });

    /**
     * Best-effort metadata.
     */
    await this.updateLastLoginAt(user.id);

    return {
      response: loginResponseSchema.parse({
        accessToken,

        expiresIn: accessExpiresInSeconds,

        user: {
          id: user.id,

          fullName: user.fullName,

          email: user.email,

          phone: user.phone,

          status: user.status,

          role: user.role.roleName,

          avatar: user.avatar,
        },
      }),

      refreshToken,
    };
  }

  // ======================================================
  // PRIVATE HELPERS
  // ======================================================

  private normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
  }

  private loginAttemptKey(email: string): string {
    return redisKey.rateLimitLogin(
      createHash('sha256').update(this.normalizeEmail(email)).digest('hex'),
    );
  }

  /**
   * API:
   * YYYY-MM-DD
   *
   * PostgreSQL:
   * DATE
   */
  private parseDateOnly(value: string): Date {
    return new Date(`${value}T00:00:00.000Z`);
  }

  private serializeDateOnly(value: Date | null): string | null {
    if (!value) {
      return null;
    }

    return value.toISOString().slice(0, 10);
  }

  private async ensureRegisterIdentityAvailable(
    email: string,
    phone?: string,
  ): Promise<void> {
    const existingUser = await this.prismaService.user.findFirst({
      where: {
        OR: [
          {
            email,
          },

          ...(phone
            ? [
                {
                  phone,
                },
              ]
            : []),
        ],
      },

      select: {
        email: true,
        phone: true,
      },
    });

    if (!existingUser) {
      return;
    }

    if (existingUser.email === email) {
      throw new ConflictAppException(ErrorCode.USER_EMAIL_EXISTS);
    }

    if (phone && existingUser.phone === phone) {
      throw new ConflictAppException(ErrorCode.USER_PHONE_EXISTS);
    }
  }

  private async updateLastLoginAt(userId: string): Promise<void> {
    try {
      await this.prismaService.user.update({
        where: {
          id: userId,
        },

        data: {
          lastLoginAt: new Date(),
        },

        select: {
          id: true,
        },
      });
    } catch {
      /**
       * Không làm login fail chỉ vì
       * update metadata thất bại.
       */
      this.logger.warn(`Failed to update lastLoginAt for user ${userId}`);
    }
  }

  private createForgotPasswordResponse(): ForgotPasswordResponse {
    return forgotPasswordResponseSchema.parse({
      message:
        'Nếu tài khoản tồn tại, hướng dẫn đặt lại mật khẩu sẽ được gửi đến email.',
    });
  }

  private createLogoutResponse(): LogoutResponse {
    return logoutResponseSchema.parse({
      message: 'Đăng xuất thành công',
    });
  }

  private invalidResetToken(): BadRequestAppException {
    return new BadRequestAppException(ErrorCode.AUTH_RESET_TOKEN_INVALID);
  }
}
