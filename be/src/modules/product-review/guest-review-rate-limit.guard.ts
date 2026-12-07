import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { createHash } from 'node:crypto';
import { TooManyRequestsAppException } from 'src/common/exceptions/app.exception';
import { ErrorCode } from 'src/common/constants/error-code.constant';
import { redisKey } from 'src/infrastructure/redis/redis-key.util';
import { RedisService } from 'src/infrastructure/redis/redis.service';
import { getClientIp } from 'src/common/utils/client-ip.util';

@Injectable()
export class GuestReviewRateLimitGuard implements CanActivate {
  constructor(private readonly redis: RedisService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const ipHash = createHash('sha256').update(getClientIp(request)).digest('hex');
    const [count, ttl] = (await this.redis.getClient().eval(
      `
        local count = redis.call('INCR', KEYS[1])
        if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
        return { count, redis.call('TTL', KEYS[1]) }
      `,
      1,
      redisKey.rateLimitGuestReviewIp(ipHash),
      '3600',
    )) as [number, number];

    if (Number(count) > 30) {
      throw new TooManyRequestsAppException(
        ErrorCode.SYS_TOO_MANY_REQUESTS,
        Math.max(1, Number(ttl)),
      );
    }
    return true;
  }
}
