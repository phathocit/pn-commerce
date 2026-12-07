import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { ErrorCode } from 'src/common/constants/error-code.constant';
import { TooManyRequestsAppException } from 'src/common/exceptions/app.exception';
import { getClientIp } from 'src/common/utils/client-ip.util';
import { RedisService } from 'src/infrastructure/redis/redis.service';
import { createHash } from 'node:crypto';

@Injectable()
export class ShippingQuoteRateLimitGuard implements CanActivate {
  constructor(private readonly redis: RedisService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Request>();
    const userId = request.user?.userId;
    if (!userId) return false;

    const ipHash = createHash('sha256').update(getClientIp(request)).digest('hex');
    const [userCount, ipCount, userTtl, ipTtl] = (await this.redis.getClient().eval(
      `local a = redis.call('INCR', KEYS[1]); if a == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end; local b = redis.call('INCR', KEYS[2]); if b == 1 then redis.call('EXPIRE', KEYS[2], ARGV[1]) end; return {a, b, redis.call('TTL', KEYS[1]), redis.call('TTL', KEYS[2])}`,
      2,
      `orders:shipping-quote:rate:user:${userId}`,
      `orders:shipping-quote:rate:ip:${ipHash}`,
      '60',
    )) as [number, number, number, number];

    if (Number(userCount) > 30 || Number(ipCount) > 120)
      throw new TooManyRequestsAppException(
        ErrorCode.SYS_TOO_MANY_REQUESTS,
        Math.max(1, Number(userCount) > 30 ? Number(userTtl) : Number(ipTtl)),
      );
    return true;
  }
}
