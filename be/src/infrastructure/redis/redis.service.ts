import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

import { Env } from 'config/env.config';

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

      /**
       * Chủ động connect trong onModuleInit().
       */
      lazyConnect: true,

      /**
       * Tránh retry vô hạn khi Redis gặp vấn đề.
       */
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

    if (this.client.status === 'ready') {
      await this.client.quit();
    } else {
      this.client.disconnect();
    }

    this.logger.log('Disconnected from Redis!');
  }

  /**
   * Dùng cho các trường hợp cần:
   *
   * - MULTI
   * - Lua script
   * - transaction đặc biệt
   *
   * Không nên dùng trực tiếp tràn lan
   * ở business service.
   */
  getClient(): Redis {
    return this.client;
  }

  // ======================================================
  // STRING
  // ======================================================

  async get(key: string): Promise<string | null> {
    return this.client.get(key);
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    if (ttlSeconds !== undefined) {
      await this.client.set(key, value, 'EX', ttlSeconds);

      return;
    }

    await this.client.set(key, value);
  }

  async del(...keys: string[]): Promise<number> {
    if (keys.length === 0) {
      return 0;
    }

    return this.client.del(...keys);
  }

  async exists(key: string): Promise<boolean> {
    const result = await this.client.exists(key);

    return result === 1;
  }

  async expire(key: string, ttlSeconds: number): Promise<boolean> {
    const result = await this.client.expire(key, ttlSeconds);

    return result === 1;
  }

  async ttl(key: string): Promise<number> {
    return this.client.ttl(key);
  }

  // ======================================================
  // HASH
  // ======================================================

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

  async hIncrBy(
    key: string,
    field: string,
    increment: number,
  ): Promise<number> {
    return this.client.hincrby(key, field, increment);
  }

  // ======================================================
  // SET
  // ======================================================

  async sAdd(key: string, ...members: string[]): Promise<number> {
    if (members.length === 0) {
      return 0;
    }

    return this.client.sadd(key, ...members);
  }

  async sRem(key: string, ...members: string[]): Promise<number> {
    if (members.length === 0) {
      return 0;
    }

    return this.client.srem(key, ...members);
  }

  async sMembers(key: string): Promise<string[]> {
    return this.client.smembers(key);
  }

  async sCard(key: string): Promise<number> {
    return this.client.scard(key);
  }

  // ======================================================
  // JSON
  // ======================================================

  async jSet<T>(key: string, value: T, ttlSeconds?: number): Promise<void> {
    const serialized = JSON.stringify(value);

    await this.set(key, serialized, ttlSeconds);
  }

  async jGet<T>(key: string): Promise<T | null> {
    const value = await this.get(key);

    if (!value) {
      return null;
    }

    return JSON.parse(value) as T;
  }
}
