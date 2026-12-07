import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomInt } from 'node:crypto';
import { Env } from 'config/env.config';
import { PrismaService } from 'src/infrastructure/database/prisma.service';
import { RedisService } from 'src/infrastructure/redis/redis.service';
import { MailService } from '../mail/mail.service';
import { TooManyRequestsAppException } from 'src/common/exceptions/app.exception';
import { ErrorCode } from 'src/common/constants/error-code.constant';
import {
  RequestGuestOrderLookupCodeDto,
  VerifyGuestOrderLookupCodeDto,
} from './dto/guest-order-lookup.dto';

const GENERIC_MESSAGE =
  'Nếu thông tin khớp với đơn hàng, mã xác minh sẽ được gửi đến email đặt hàng.';

@Injectable()
export class GuestOrderLookupService {
  private readonly logger = new Logger(GuestOrderLookupService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly mail: MailService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  private normalize(dto: { orderCode: string; email: string }) {
    return {
      orderCode: dto.orderCode.trim().toUpperCase(),
      email: dto.email.trim().toLowerCase(),
    };
  }

  private digest(value: string) {
    return createHmac(
      'sha256',
      this.config.getOrThrow('JWT_ACCESS_SECRET', { infer: true }),
    )
      .update(value)
      .digest('hex');
  }

  private async hitLimit(key: string, limit: number, seconds: number) {
    const result = (await this.redis.getClient().eval(
      `
      local count = redis.call('INCR', KEYS[1])
      if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
      return { count, redis.call('TTL', KEYS[1]) }
    `,
      1,
      key,
      String(seconds),
    )) as [number, number];
    return {
      allowed: Number(result[0]) <= limit,
      retryAfter: Math.max(1, Number(result[1])),
    };
  }

  async requestCode(input: RequestGuestOrderLookupCodeDto, ip: string) {
    const { orderCode, email } = this.normalize(input);
    const ipLimit = await this.hitLimit(
      `guest-order-lookup:request:ip:${this.digest(ip)}`,
      10,
      900,
    );
    if (!ipLimit.allowed) return { message: GENERIC_MESSAGE };

    const order = await this.prisma.order.findFirst({
      where: {
        orderCode,
        receiverEmail: { equals: email, mode: 'insensitive' },
        userId: null,
      },
      select: {
        id: true,
        orderCode: true,
        receiverName: true,
        receiverEmail: true,
      },
    });
    if (!order) return { message: GENERIC_MESSAGE };

    const emailLimit = await this.hitLimit(
      `guest-order-lookup:request:email:${this.digest(email)}`,
      3,
      900,
    );
    if (!emailLimit.allowed) return { message: GENERIC_MESSAGE };

    const key = `guest-order-lookup:code:${this.digest(`${orderCode}:${email}`)}`;
    const cooldown = await this.redis
      .getClient()
      .set(`${key}:cooldown`, '1', 'EX', 60, 'NX');
    if (cooldown !== 'OK') return { message: GENERIC_MESSAGE };

    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await this.redis.jSet(
      key,
      {
        orderId: order.id,
        codeHash: this.digest(`${orderCode}:${email}:${code}`),
        attempts: 0,
      },
      600,
    );
    try {
      await this.mail.sendGuestOrderLookupCode({
        email: order.receiverEmail,
        name: order.receiverName,
        orderCode,
        code,
      });
    } catch {
      await this.redis.del(key, `${key}:cooldown`);
      this.logger.error('Could not send guest order lookup code');
    }
    return { message: GENERIC_MESSAGE };
  }

  async verifyCode(input: VerifyGuestOrderLookupCodeDto, ip: string) {
    const { orderCode, email } = this.normalize(input);
    const ipLimit = await this.hitLimit(
      `guest-order-lookup:verify:ip:${this.digest(ip)}`,
      30,
      60,
    );
    if (!ipLimit.allowed)
      throw new TooManyRequestsAppException(
        ErrorCode.SYS_TOO_MANY_REQUESTS,
        ipLimit.retryAfter,
      );
    const key = `guest-order-lookup:code:${this.digest(`${orderCode}:${email}`)}`;
    const orderId = (await this.redis.getClient().eval(
      `
      local raw = redis.call('GET', KEYS[1])
      if not raw then return '' end
      local data = cjson.decode(raw)
      if data.attempts >= 5 then redis.call('DEL', KEYS[1]); return '' end
      if data.codeHash ~= ARGV[1] then
        data.attempts = data.attempts + 1
        if data.attempts >= 5 then redis.call('DEL', KEYS[1])
        else redis.call('SET', KEYS[1], cjson.encode(data), 'EX', math.max(1, redis.call('TTL', KEYS[1]))) end
        return ''
      end
      redis.call('DEL', KEYS[1])
      return data.orderId
    `,
      1,
      key,
      this.digest(`${orderCode}:${email}:${input.code}`),
    )) as string;
    if (!orderId)
      throw new BadRequestException(
        'Mã xác minh không đúng hoặc đã hết hạn. Hãy yêu cầu mã mới.',
      );

    const order = await this.prisma.order.findFirst({
      where: {
        id: orderId,
        orderCode,
        receiverEmail: { equals: email, mode: 'insensitive' },
        userId: null,
      },
      select: {
        id: true,
        orderCode: true,
        status: true,
        cancelNote: true,
        createdAt: true,
        receiverName: true,
        shippingAddress: true,
        subtotal: true,
        vatAmount: true,
        shippingFee: true,
        totalAmount: true,
        requiresShippingConfirmation: true,
        payment: { select: { method: true, status: true, note: true } },
        items: {
          select: {
            id: true,
            quantity: true,
            unitPrice: true,
            subtotal: true,
            productSnapshot: true,
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!order)
      throw new BadRequestException(
        'Mã xác minh không đúng hoặc đã hết hạn. Hãy yêu cầu mã mới.',
      );
    return order;
  }
}
