import { Injectable, InternalServerErrorException } from '@nestjs/common';

import { RedisService } from '../../../infrastructure/redis/redis.service';
import { redisKey } from '../../../infrastructure/redis/redis-key.util';

import {
  AuthSession,
  CreateAuthSessionParams,
} from '../types/auth-session.type';
import { ConfigService } from '@nestjs/config';
import { Env } from 'config/env.config';
import { PrismaService } from 'src/infrastructure/database/prisma.service';

export type RefreshRotationResult = 'CURRENT' | 'GRACE' | 'INVALID';

@Injectable()
export class AuthSessionService {
  constructor(
    private readonly redisService: RedisService,
    private readonly configService: ConfigService<Env, true>,
    private readonly prisma: PrismaService,
  ) {}

  async isUserActiveWithRole(userId: string, role: string): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        status: true,
        deletedAt: true,
        role: { select: { roleName: true } },
      },
    });
    return Boolean(
      user && user.status === 'ACTIVE' && user.deletedAt === null && user.role.roleName === role,
    );
  }

  /**
   * Tạo session mới sau khi login/register.
   *
   * Session:
   *
   * auth:session:{sessionId}
   *
   * User session index:
   *
   * auth:user-sessions:{userId}
   */
  async create(params: CreateAuthSessionParams): Promise<AuthSession> {
    if (params.ttlSeconds <= 0) {
      throw new Error('Session TTL must be greater than 0');
    }

    const sessionKey = redisKey.authSession(params.sessionId);

    const userSessionsKey = redisKey.authUserSessions(params.userId);

    const now = new Date();

    const expiresAt = new Date(now.getTime() + params.ttlSeconds * 1000);

    const session: AuthSession = {
      userId: params.userId,

      refreshTokenHash: params.refreshTokenHash,

      createdAt: now.toISOString(),

      expiresAt: expiresAt.toISOString(),

      ...(params.userAgent
        ? {
            userAgent: params.userAgent,
          }
        : {}),

      ...(params.ip
        ? {
            ip: params.ip,
          }
        : {}),
    };

    const hashValues: Record<string, string> = {
      userId: session.userId,

      refreshTokenHash: session.refreshTokenHash,

      createdAt: session.createdAt,

      expiresAt: session.expiresAt,
    };

    if (session.userAgent) {
      hashValues.userAgent = session.userAgent;
    }

    if (session.ip) {
      hashValues.ip = session.ip;
    }

    const client = this.redisService.getClient();

    /**
     * Atomic-ish transaction:
     *
     * - tạo session
     * - set TTL
     * - add session vào user index
     * - set TTL cho index
     */
    const results = await client
      .multi()

      .hset(sessionKey, hashValues)

      .expire(sessionKey, params.ttlSeconds)

      .sadd(userSessionsKey, params.sessionId)

      .expire(userSessionsKey, params.ttlSeconds)

      .exec();

    this.assertTransaction(results);

    return session;
  }

  /**
   * Lấy session từ Redis.
   *
   * Nếu Redis key không tồn tại:
   * => session expired / revoked.
   */
  async get(sessionId: string): Promise<AuthSession | null> {
    const sessionKey = redisKey.authSession(sessionId);

    const values = await this.redisService.hGetAll(sessionKey);

    if (Object.keys(values).length === 0) {
      return null;
    }

    /**
     * Session malformed không được xem
     * là session hợp lệ.
     */
    if (
      !values.userId ||
      !values.refreshTokenHash ||
      !values.createdAt ||
      !values.expiresAt
    ) {
      return null;
    }

    return {
      userId: values.userId,

      refreshTokenHash: values.refreshTokenHash,

      createdAt: values.createdAt,

      expiresAt: values.expiresAt,

      userAgent: values.userAgent || undefined,

      ip: values.ip || undefined,
    };
  }

  /**
   * Rotate refresh token hash theo kiểu
   * compare-and-swap atomic.
   *
   * expectedHash phải đúng với hash
   * hiện tại thì Redis mới update.
   *
   * Điều này ngăn hai refresh request
   * cùng sử dụng một refresh token cũ.
   */
  async rotateRefreshTokenHash(
    sessionId: string,
    incomingTokenHash: string,
    newTokenHash: string,
  ): Promise<RefreshRotationResult> {
    const graceSeconds = this.configService.getOrThrow(
      'AUTH_REFRESH_GRACE_SECONDS',
      {
        infer: true,
      },
    );

    const maxGraceTokens = this.configService.getOrThrow(
      'AUTH_REFRESH_GRACE_MAX_TOKENS',
      {
        infer: true,
      },
    );

    const sessionKey = redisKey.authSession(sessionId);

    const graceKey = redisKey.authSessionRefreshGrace(sessionId);

    const script = `
    local sessionKey = KEYS[1]
    local graceKey = KEYS[2]

    local incomingHash = ARGV[1]
    local newHash = ARGV[2]

    local graceSeconds =
      tonumber(ARGV[3])

    local maxGraceTokens =
      tonumber(ARGV[4])

    -- ==========================================
    -- 1. Session phải tồn tại
    -- ==========================================

    if redis.call(
      'EXISTS',
      sessionKey
    ) == 0 then
      return -1
    end

    -- Absolute TTL phải còn hiệu lực.
    local sessionTtl =
      redis.call(
        'PTTL',
        sessionKey
      )

    if sessionTtl <= 0 then
      return -1
    end

    local currentHash =
      redis.call(
        'HGET',
        sessionKey,
        'refreshTokenHash'
      )

    if not currentHash then
      return -1
    end

    -- ==========================================
    -- 2. Lấy Redis server time
    -- ==========================================

    local redisTime =
      redis.call('TIME')

    local nowMs =
      tonumber(redisTime[1]) * 1000 +
      math.floor(
        tonumber(redisTime[2]) / 1000
      )

    local graceUntilMs =
      nowMs +
      graceSeconds * 1000

    -- ==========================================
    -- 3. Cleanup token grace hết hạn
    -- ==========================================

    redis.call(
      'ZREMRANGEBYSCORE',
      graceKey,
      '-inf',
      nowMs
    )

    -- ==========================================
    -- 4. Xác định incoming token
    --
    -- 1 = CURRENT
    -- 2 = GRACE
    -- 0 = INVALID
    -- ==========================================

    local source = 0

    if incomingHash == currentHash then
      source = 1
    else
      local graceScore =
        redis.call(
          'ZSCORE',
          graceKey,
          incomingHash
        )

      if graceScore and
         tonumber(graceScore) > nowMs then
        source = 2
      else
        return 0
      end
    end

    -- ==========================================
    -- 5. Current token cũ trở thành GRACE
    -- ==========================================

    redis.call(
      'ZREM',
      graceKey,
      newHash
    )

    if currentHash ~= newHash then
      redis.call(
        'ZADD',
        graceKey,
        graceUntilMs,
        currentHash
      )
    end

    -- ==========================================
    -- 6. New token trở thành CURRENT
    -- ==========================================

    redis.call(
      'HSET',
      sessionKey,
      'refreshTokenHash',
      newHash
    )

    -- HSET không thay TTL session.
    -- Absolute expiration được giữ nguyên.

    -- ==========================================
    -- 7. Giới hạn số grace token
    -- ==========================================

    local graceCount =
      redis.call(
        'ZCARD',
        graceKey
      )

    if graceCount >
       maxGraceTokens then

      redis.call(
        'ZREMRANGEBYRANK',
        graceKey,
        0,
        graceCount -
        maxGraceTokens -
        1
      )
    end

    -- ==========================================
    -- 8. Grace key tự expire
    -- ==========================================

    local newest =
      redis.call(
        'ZREVRANGE',
        graceKey,
        0,
        0,
        'WITHSCORES'
      )

    if newest[2] then
      redis.call(
        'PEXPIREAT',
        graceKey,
        math.floor(
          tonumber(newest[2])
        )
      )
    end

    return source
  `;

    const client = this.redisService.getClient();

    const result = await client.eval(
      script,
      2,

      sessionKey,
      graceKey,

      incomingTokenHash,
      newTokenHash,

      graceSeconds.toString(),
      maxGraceTokens.toString(),
    );

    const code = Number(result);

    if (code === 1) {
      return 'CURRENT';
    }

    if (code === 2) {
      return 'GRACE';
    }

    return 'INVALID';
  }

  /**
   * Revoke một session.
   *
   * Ví dụ:
   * - logout thiết bị hiện tại
   * - admin revoke một device session
   */
  async revoke(userId: string, sessionId: string): Promise<void> {
    const sessionKey = redisKey.authSession(sessionId);

    const userSessionsKey = redisKey.authUserSessions(userId);

    const client = this.redisService.getClient();

    const graceKey = redisKey.authSessionRefreshGrace(sessionId);

    const results = await client
      .multi()

      .del(sessionKey)

      .srem(userSessionsKey, sessionId)

      .del(graceKey)

      .exec();

    this.assertTransaction(results);

    /**
     * Nếu user không còn session nào
     * thì xóa luôn index.
     */
    const remaining = await this.redisService.sCard(userSessionsKey);

    if (remaining === 0) {
      await this.redisService.del(userSessionsKey);
    }
  }

  /**
   * Revoke toàn bộ session của user.
   *
   * Dùng khi:
   *
   * - reset password
   * - change password
   * - logout all devices
   * - account bị khóa
   */
  async revokeAll(userId: string): Promise<void> {
    const userSessionsKey = redisKey.authUserSessions(userId);

    const sessionIds = await this.redisService.sMembers(userSessionsKey);

    /**
     * Index không có hoặc rỗng.
     */
    if (sessionIds.length === 0) {
      await this.redisService.del(userSessionsKey);

      return;
    }

    const client = this.redisService.getClient();

    const transaction = client.multi();

    for (const sessionId of sessionIds) {
      transaction.del(redisKey.authSession(sessionId));
      transaction.del(redisKey.authSessionRefreshGrace(sessionId));
    }

    transaction.del(userSessionsKey);

    const results = await transaction.exec();

    this.assertTransaction(results);
  }

  /**
   * Session có đang tồn tại không.
   */
  async exists(sessionId: string): Promise<boolean> {
    return this.redisService.exists(redisKey.authSession(sessionId));
  }

  /**
   * TTL còn lại của session.
   *
   * Redis:
   *
   * > 0 = TTL còn lại
   * -1  = key không có expiry
   * -2  = key không tồn tại
   */
  async ttl(sessionId: string): Promise<number> {
    return this.redisService.ttl(redisKey.authSession(sessionId));
  }

  /**
   * Kiểm tra Redis MULTI transaction.
   */
  private assertTransaction(
    results: Array<[Error | null, unknown]> | null,
  ): void {
    if (!results) {
      throw new InternalServerErrorException('Redis transaction failed');
    }

    const hasError = results.some(([error]) => error !== null);

    if (hasError) {
      throw new InternalServerErrorException('Redis transaction failed');
    }
  }
}
