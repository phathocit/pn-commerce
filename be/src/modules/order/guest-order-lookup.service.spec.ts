import { GuestOrderLookupService } from './guest-order-lookup.service';

describe('GuestOrderLookupService', () => {
  const prisma = { order: { findFirst: jest.fn() } };
  const redisClient = { eval: jest.fn(), set: jest.fn() };
  const redis = {
    getClient: () => redisClient,
    jSet: jest.fn(),
    del: jest.fn(),
  };
  const sentCodes: string[] = [];
  const mail = {
    sendGuestOrderLookupCode: jest.fn((params: { code: string }) => {
      sentCodes.push(params.code);
    }),
  };
  const config = { getOrThrow: () => 'a'.repeat(32) };
  const service = new GuestOrderLookupService(
    prisma as never,
    redis as never,
    mail as never,
    config as never,
  );

  beforeEach(() => jest.clearAllMocks());

  it('sends a one-time code only for a matching guest order', async () => {
    redisClient.eval.mockResolvedValue([1, 900]);
    redisClient.set.mockResolvedValue('OK');
    prisma.order.findFirst.mockResolvedValue({
      id: 'order-1',
      orderCode: 'VNX-12345',
      receiverName: 'An',
      receiverEmail: 'an@example.com',
    });
    const result = await service.requestCode(
      { orderCode: 'vnx-12345', email: 'AN@example.com' },
      '127.0.0.1',
    );

    expect(result.message).toContain('Nếu thông tin khớp');
    expect(prisma.order.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          orderCode: 'VNX-12345',
          receiverEmail: { equals: 'an@example.com', mode: 'insensitive' },
          userId: null,
        },
      }),
    );
    expect(redis.jSet).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ orderId: 'order-1', attempts: 0 }),
      600,
    );
    expect(mail.sendGuestOrderLookupCode).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'an@example.com',
        orderCode: 'VNX-12345',
      }),
    );
    expect(sentCodes.at(-1)).toMatch(/^\d{6}$/);
  });

  it('returns the order only after Redis accepts the one-time code', async () => {
    redisClient.eval
      .mockResolvedValueOnce([1, 60])
      .mockResolvedValueOnce('order-1');
    const order = {
      id: 'order-1',
      orderCode: 'VNX-12345',
      status: 'PENDING',
      items: [],
    };
    prisma.order.findFirst.mockResolvedValue(order);

    await expect(
      service.verifyCode({
        orderCode: 'VNX-12345',
        email: 'an@example.com',
        code: '012345',
      }, '127.0.0.1'),
    ).resolves.toBe(order);
    expect(prisma.order.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 'order-1',
          orderCode: 'VNX-12345',
          receiverEmail: { equals: 'an@example.com', mode: 'insensitive' },
          userId: null,
        },
      }),
    );
  });
});
