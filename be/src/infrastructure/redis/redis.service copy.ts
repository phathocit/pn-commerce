import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Env } from 'config/env.config';
import Redis from 'ioredis';
import { redisKey } from './redis-key.util';
import { InternalServerError } from 'src/common/exceptions/app.exception';
import { ErrorCode } from 'src/common/constants/error-code.constant';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);

  private readonly client: Redis;

  constructor(private readonly configService: ConfigService<Env, true>) {
    const host = this.configService.getOrThrow('REDIS_HOST', {
      infer: true,
    });

    const port = this.configService.getOrThrow('REDIS_PORT', {
      infer: true,
    });

    this.client = new Redis({
      host,
      port,
      lazyConnect: true,
      maxRetriesPerRequest: 3,
    });
  }

  async onModuleInit(): Promise<void> {
    await this.client.connect();

    const result = await this.client.ping();

    this.logger.log(`Redis connected: ${result}`);
  }

  async onModuleDestroy(): Promise<void> {
    this.logger.log('Disconnecting from Redis...');
    await this.client.quit();
    this.logger.log('Disconnected from Redis!');
  }

  getClient(): Redis {
    return this.client;
  }

  // String
  async sGet(key: string): Promise<string | null> {
    return this.client.get(key);
  }

  async sSet(key: string, value: string, ttlSeconds?: number): Promise<void> {
    if (ttlSeconds) {
      await this.client.set(key, value, 'EX', ttlSeconds);
      return;
    }

    await this.client.set(key, value);
  }

  async sDel(key: string): Promise<number> {
    return this.client.del(key);
  }

  async sExists(key: string): Promise<boolean> {
    const result = await this.client.exists(key);

    return result === 1;
  }

  async sExpire(key: string, ttlSeconds: number): Promise<boolean> {
    const result = await this.client.expire(key, ttlSeconds);

    return result === 1;
  }

  // Hash
  async hSet(key: string, values: Record<string, string>): Promise<void> {
    await this.client.hset(key, values);
  }

  async hGet(key: string, field: string): Promise<string | null> {
    return this.client.hget(key, field);
  }

  async hGetAll(key: string): Promise<Record<string, string>> {
    return this.client.hgetall(key);
  }

  async hDel(key: string, ...fields: string[]): Promise<number> {
    if (fields.length === 0) {
      return 0;
    }

    return this.client.hdel(key, ...fields);
  }

  // Set
  async sAdd(key: string, ...members: string[]): Promise<number> {
    return this.client.sadd(key, ...members);
  }

  async sRem(key: string, ...members: string[]): Promise<number> {
    return this.client.srem(key, ...members);
  }

  async sMembers(key: string): Promise<string[]> {
    return this.client.smembers(key);
  }

  // Json
  async jSet<T>(key: string, value: T, ttlSeconds?: number): Promise<void> {
    const serialized = JSON.stringify(value);

    await this.sSet(key, serialized, ttlSeconds);
  }

  async jGet<T>(key: string): Promise<T | null> {
    const value = await this.sGet(key);

    if (!value) {
      return null;
    }

    return JSON.parse(value) as T;
  }

  //
  async ttl(key: string): Promise<number> {
    return this.client.ttl(key);
  }

  //
  async rotateRefreshTokenHash(
    sessionKey: string,
    expectedHash: string,
    newHash: string,
  ): Promise<boolean> {
    const script = `
    local currentHash =
      redis.call(
        'HGET',
        KEYS[1],
        'refreshTokenHash'
      )

    if not currentHash then
      return 0
    end

    if currentHash ~= ARGV[1] then
      return 0
    end

    redis.call(
      'HSET',
      KEYS[1],
      'refreshTokenHash',
      ARGV[2]
    )

    return 1
  `;

    const result = await this.client.eval(
      script,
      1,
      sessionKey,
      expectedHash,
      newHash,
    );

    return result === 1;
  }

  //
  async deleteUserSession(
    sessionKey: string,
    userSessionsKey: string,
    sessionId: string,
  ): Promise<void> {
    const results = await this.client
      .multi()
      .del(sessionKey)
      .srem(userSessionsKey, sessionId)
      .exec();

    if (!results) {
      throw new Error('Failed to delete Redis session');
    }

    const hasError = results.some(([error]) => error !== null);

    if (hasError) {
      throw new Error('Failed to delete Redis session');
    }
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    if (ttlSeconds) {
      await this.client.set(key, value, 'EX', ttlSeconds);

      return;
    }

    await this.client.set(key, value);
  }

  async get(key: string): Promise<string | null> {
    return this.client.get(key);
  }

  async del(...keys: string[]): Promise<number> {
    if (keys.length === 0) {
      return 0;
    }

    return this.client.del(...keys);
  }

  async hIncrBy(
    key: string,
    field: string,
    increment: number,
  ): Promise<number> {
    return this.client.hincrby(key, field, increment);
  }

  async completePasswordReset(resetKey: string, userId: string): Promise<void> {
    const userSessionsKey = redisKey.authUserSessions(userId);

    const sessionIds = await this.client.smembers(userSessionsKey);

    const transaction = this.client.multi();

    transaction.del(resetKey);

    for (const sessionId of sessionIds) {
      transaction.del(redisKey.authSession(sessionId));
    }

    transaction.del(userSessionsKey);

    const results = await transaction.exec();

    if (!results) {
      throw new InternalServerError(ErrorCode.SYS_INTERNAL_ERROR);
    }

    const hasError = results.some(([error]) => error !== null);

    if (hasError) {
      throw new InternalServerError(ErrorCode.SYS_INTERNAL_ERROR);
    }
  }

  async incrementCartItem(
    key: string,
    productId: string,
    increment: number,
    maxQuantity: number,
  ): Promise<number> {
    const script = `
    local current = redis.call(
      'HGET',
      KEYS[1],
      ARGV[1]
    )

    local currentQuantity =
      tonumber(current) or 0

    local increment =
      tonumber(ARGV[2])

    local maxQuantity =
      tonumber(ARGV[3])

    local newQuantity =
      currentQuantity + increment

    if newQuantity > maxQuantity then
      return -1
    end

    redis.call(
      'HSET',
      KEYS[1],
      ARGV[1],
      newQuantity
    )

    return newQuantity
  `;

    const result = await this.client.eval(
      script,
      1,
      key,
      productId,
      increment,
      maxQuantity,
    );

    return Number(result);
  }

  async setCartItemQuantity(
    key: string,
    productId: string,
    quantity: number,
    maxQuantity: number,
  ): Promise<number> {
    const script = `
    local quantity =
      tonumber(ARGV[2])

    local maxQuantity =
      tonumber(ARGV[3])

    if quantity < 1 then
      return -2
    end

    if quantity > maxQuantity then
      return -1
    end

    redis.call(
      'HSET',
      KEYS[1],
      ARGV[1],
      quantity
    )

    return quantity
  `;

    const result = await this.client.eval(
      script,
      1,
      key,
      productId,
      quantity,
      maxQuantity,
    );

    return Number(result);
  }
}
