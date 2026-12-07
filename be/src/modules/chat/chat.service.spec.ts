import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ChatService } from './chat.service';
import { PrismaService } from 'src/infrastructure/database/prisma.service';
import { RedisService } from 'src/infrastructure/redis/redis.service';
import { ConfigService } from '@nestjs/config';
import { Env } from 'config/env.config';

describe('ChatService', () => {
  it('hashes an anonymous chat session and rejects malformed session tokens', () => {
    const service = new ChatService(
      {} as PrismaService,
      {} as RedisService,
      {} as ConfigService<Env, true>,
      {} as never,
    );
    const token = 'a'.repeat(64);
    expect(service.guestUserId(token)).toMatch(/^guest-[a-f0-9]{64}$/);
    expect(service.guestUserId(token)).toBe(service.guestUserId(token));
    expect(() => service.guestUserId('short')).toThrow(BadRequestException);
  });

  it('stores guest messages without a user account and applies both session and IP limits', async () => {
    const token = 'b'.repeat(64);
    const now = new Date();
    const redisKeys: string[] = [];
    const tx = {
      chatMessage: { create: jest.fn().mockResolvedValue({
        id: 'guest-message', conversationId: 'guest-conversation', authorId: null,
        senderName: 'Khách vãng lai', source: 'WEB_CUSTOMER', visibility: 'CUSTOMER',
        content: 'Cần tư vấn', createdAt: now,
      }) },
      chatConversation: { update: jest.fn().mockResolvedValue({}), findUnique: jest.fn().mockResolvedValue({ status: 'OPEN', controlMode: 'AI_ACTIVE', assignmentStatus: 'UNASSIGNED', assignedAdminId: null, controlVersion: 0, shoppingContext: null, shoppingContextAt: null, telegramThreadId: null }) },
      $queryRaw: jest.fn(),
      chatTelegramSettings: { findUnique: jest.fn().mockResolvedValue({ enabled: false }) },
    };
    const prisma = {
      chatConversation: { findFirst: jest.fn().mockResolvedValue({ id: 'guest-conversation', guestName: null, status: 'OPEN', createdAt: now }) },
      $transaction: jest.fn((callback: (value: typeof tx) => unknown) => callback(tx)),
    } as unknown as PrismaService;
    const redis = {
      getClient: () => ({
        incr: jest.fn(async (key: string) => { redisKeys.push(key); return 1; }),
        expire: jest.fn().mockResolvedValue(1),
        set: jest.fn().mockResolvedValue('OK'),
      }),
    } as unknown as RedisService;
    const notifications = { recordForAdmins: jest.fn(), publishDedupeKey: jest.fn().mockResolvedValue(undefined) };
    const service = new ChatService(prisma, redis, {} as ConfigService<Env, true>, notifications as never);

    const batchGroupId = '123e4567-e89b-42d3-a456-426614174000';
    const message = await service.sendFromWeb(service.guestUserId(token), 'GUEST', 'Cần tư vấn', undefined, undefined, undefined, '192.0.2.1', false, batchGroupId);

    expect(prisma.chatConversation.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { guestSessionHash: expect.any(String), status: 'OPEN' },
    }));
    expect(tx.chatMessage.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ authorId: null, senderName: 'Khách vãng lai', batchGroupId }),
    }));
    expect(redisKeys).toHaveLength(2);
    expect(message.authorId).toBeNull();
    expect(notifications.recordForAdmins).toHaveBeenCalled();
  });

  it('rejects malformed chat batch group ids', async () => {
    const service = new ChatService({} as PrismaService, {} as RedisService, {} as ConfigService<Env, true>, {} as never);
    await expect(service.sendFromWeb('customer-1', 'CUSTOMER', 'tin nhắn', undefined, undefined, undefined, undefined, false, 'invalid'))
      .rejects.toThrow(BadRequestException);
  });

  it('throttles a guest session after 15 messages in one minute', async () => {
    const token = 'c'.repeat(64);
    const prisma = { chatConversation: { upsert: jest.fn() } } as unknown as PrismaService;
    const redis = {
      getClient: () => ({
        incr: jest.fn(async (key: string) => key.startsWith('chat:rate:guest-ip:') ? 1 : 16),
        expire: jest.fn().mockResolvedValue(1),
      }),
    } as unknown as RedisService;
    const service = new ChatService(prisma, redis, {} as ConfigService<Env, true>, {} as never);

    await expect(service.sendFromWeb(service.guestUserId(token), 'GUEST', 'spam', undefined, undefined, undefined, '192.0.2.2'))
      .rejects.toMatchObject({ status: 429 });
    expect(prisma.chatConversation.upsert).not.toHaveBeenCalled();
  });

  it('throttles guest messages from one IP after 60 per minute', async () => {
    const token = 'd'.repeat(64);
    const redis = {
      getClient: () => ({
        incr: jest.fn(async (key: string) => key.startsWith('chat:rate:guest-ip:') ? 61 : 1),
        expire: jest.fn().mockResolvedValue(1),
      }),
    } as unknown as RedisService;
    const service = new ChatService({} as PrismaService, redis, {} as ConfigService<Env, true>, {} as never);

    await expect(service.sendFromWeb(service.guestUserId(token), 'GUEST', 'spam', undefined, undefined, undefined, '192.0.2.3'))
      .rejects.toMatchObject({ status: 429 });
  });

  it('rejects an identical guest text sent again within five seconds', async () => {
    const redis = {
      getClient: () => ({
        incr: jest.fn().mockResolvedValue(1),
        expire: jest.fn().mockResolvedValue(1),
        set: jest.fn().mockResolvedValue(null),
      }),
    } as unknown as RedisService;
    const prisma = { chatConversation: { upsert: jest.fn() } } as unknown as PrismaService;
    const service = new ChatService(prisma, redis, {} as ConfigService<Env, true>, {} as never);

    await expect(service.sendFromWeb(service.guestUserId('e'.repeat(64)), 'GUEST', 'same message', undefined, undefined, undefined, '192.0.2.4'))
      .rejects.toMatchObject({ status: 409 });
    expect(prisma.chatConversation.upsert).not.toHaveBeenCalled();
  });

  it('does not expose a customer chat image to another customer', async () => {
    const prisma = {
      chatMessage: {
        findUnique: jest.fn().mockResolvedValue({
          imageStorageKey:
            'chat/customer-1/123e4567-e89b-12d3-a456-426614174000.webp',
          visibility: 'CUSTOMER',
          conversation: { customerId: 'customer-1' },
        }),
      },
    } as unknown as PrismaService;
    const service = new ChatService(
      prisma,
      {} as RedisService,
      {} as ConfigService<Env, true>,
      {} as never,
    );

    await expect(
      service.getMessageImageForUser('message-1', 'customer-2', 'CUSTOMER'),
    ).rejects.toThrow('Không tìm thấy ảnh trong hội thoại.');
  });

  it('attaches the database product and selected variant to the advice message', async () => {
    const prisma = {
      product: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'product-1',
          name: 'RAM Test',
          slug: 'ram-test',
          images: [{ storageKey: 'products/ram.webp' }],
          variants: [
            {
              id: 'variant-1',
              sku: 'RAM-8',
              price: '1750000',
              pricingMode: 'FIXED',
              inventoryMode: 'TRACKED',
              inventories: [{ quantity: 5, reservedQuantity: 1 }],
              optionValues: [
                { value: { value: '8GB', option: { name: 'Dung lượng' } } },
              ],
            },
          ],
        }),
      },
    } as unknown as PrismaService;
    const service = new ChatService(
      prisma,
      {} as RedisService,
      {} as ConfigService<Env, true>,
      {} as never,
    );
    const send = jest
      .spyOn(service, 'sendFromWeb')
      .mockResolvedValue({ id: 'message-1' } as never);

    await service.sendProductAdvice('customer-1', 'product-1', 'variant-1');

    expect(send).toHaveBeenCalledWith(
      'customer-1',
      'CUSTOMER',
      'Khách muốn được tư vấn sản phẩm: RAM Test · Dung lượng: 8GB',
      undefined,
      undefined,
      {
        productId: 'product-1',
        name: 'RAM Test',
        slug: 'ram-test',
        imageStorageKey: 'products/ram.webp',
        variantId: 'variant-1',
        variantLabel: 'Dung lượng: 8GB',
        variantPrice: '1750000',
        inventoryMode: 'TRACKED',
        availableQuantity: 4,
      },
      undefined,
      false,
    );
  });

  it('lets Admin send a published product card into an existing web conversation', async () => {
    const prisma = {
      product: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'product-1',
          name: 'RAM Test',
          slug: 'ram-test',
          images: [{ storageKey: 'products/ram.webp' }],
          variants: [
            { id: 'variant-8', sku: 'RAM-8', price: '1000000', pricingMode: 'FIXED', inventoryMode: 'TRACKED', inventories: [{ quantity: 3, reservedQuantity: 1 }], optionValues: [{ value: { value: '8GB', option: { name: 'Dung lượng' } } }] },
            { id: 'variant-16', sku: 'RAM-16', price: '1750000', pricingMode: 'FIXED', inventoryMode: 'TRACKED', inventories: [{ quantity: 5, reservedQuantity: 1 }], optionValues: [{ value: { value: '16GB', option: { name: 'Dung lượng' } } }] },
          ],
        }),
      },
    } as unknown as PrismaService;
    const service = new ChatService(
      prisma,
      {} as RedisService,
      {} as ConfigService<Env, true>,
      {} as never,
    );
    const send = jest
      .spyOn(service, 'sendFromWeb')
      .mockResolvedValue({ id: 'message-1' } as never);

    const batchGroupId = '123e4567-e89b-42d3-a456-426614174001';
    await service.sendAdminProduct('admin-1', 'conversation-1', 'product-1', 'variant-16', batchGroupId);

    expect(send).toHaveBeenCalledWith(
      'admin-1',
      'ADMIN',
      'Mời bạn tham khảo sản phẩm này.',
      'conversation-1',
      undefined,
      {
        productId: 'product-1',
        name: 'RAM Test',
        slug: 'ram-test',
        imageStorageKey: 'products/ram.webp',
        variantId: 'variant-16',
        variantLabel: 'Dung lượng: 16GB',
        variantPrice: '1750000',
        inventoryMode: 'TRACKED',
        availableQuantity: 4,
      },
      undefined,
      false,
      batchGroupId,
    );
  });

  it('rejects a chat image key owned by another account', async () => {
    const service = new ChatService(
      {} as PrismaService,
      {} as RedisService,
      {} as ConfigService<Env, true>,
      {} as never,
    );

    await expect(
      service.sendFromWeb(
        'customer-1',
        'CUSTOMER',
        '',
        undefined,
        'chat/customer-2/123e4567-e89b-12d3-a456-426614174000.webp',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuses to use customer chat for an Admin account', async () => {
    const prisma = {
      user: {
        findFirst: jest.fn().mockResolvedValue({ role: { roleName: 'ADMIN' } }),
      },
    } as unknown as PrismaService;
    const service = new ChatService(
      prisma,
      {} as RedisService,
      {} as ConfigService<Env, true>,
      {} as never,
    );

    await expect(service.assertCustomerRole('admin-id')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('stores one customer message and its Telegram delivery in the same transaction', async () => {
    const now = new Date();
    const message = {
      id: 'message-1',
      conversationId: 'conversation-1',
      authorId: 'customer-1',
      senderName: 'Khách hàng',
      source: 'WEB_CUSTOMER',
      visibility: 'CUSTOMER',
      content: 'Tôi cần tư vấn máy chủ.',
      replyToMessageId: null,
      createdAt: now,
    };
    let messageCreateData: Record<string, unknown> | undefined;
    let deliveryCreateData: Record<string, unknown> | undefined;
    const tx = {
      chatMessage: {
        create: jest.fn((input: { data: Record<string, unknown> }) => {
          messageCreateData = input.data;
          return Promise.resolve(message);
        }),
      },
      chatConversation: {
        update: jest.fn().mockResolvedValue({}),
        findUnique: jest.fn().mockResolvedValue({ telegramThreadId: null }),
      },
      $queryRaw: jest.fn(),
      chatTelegramSettings: {
        findUnique: jest.fn().mockResolvedValue({ enabled: true }),
      },
      chatTelegramDelivery: {
        createMany: jest.fn().mockResolvedValue({ count: 1 }),
        create: jest.fn((input: { data: Record<string, unknown> }) => {
          deliveryCreateData = input.data;
          return Promise.resolve({});
        }),
      },
      user: {
        findMany: jest.fn().mockResolvedValue([{ id: 'admin-1' }]),
      },
      adminNotification: {
        createMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    const prisma = {
      chatConversation: {
        findFirst: jest
          .fn()
          .mockResolvedValue({ id: 'conversation-1', telegramThreadId: null, status: 'OPEN', createdAt: new Date() }),
      },
      user: {
        findUnique: jest.fn().mockResolvedValue({
          fullName: 'Khách hàng',
          status: 'ACTIVE',
          deletedAt: null,
          role: { roleName: 'CUSTOMER' },
        }),
      },
      $transaction: jest.fn(
        async (callback: (transaction: typeof tx) => Promise<unknown>) =>
          callback(tx),
      ),
    } as unknown as PrismaService;
    const redis = {
      getClient: () => ({
        incr: jest.fn().mockResolvedValue(1),
        expire: jest.fn().mockResolvedValue(1),
      }),
    } as unknown as RedisService;
    const config = {
      get: (key: string) =>
        ({
          TELEGRAM_BOT_TOKEN: 'bot-token',
          TELEGRAM_GROUP_CHAT_ID: '-100123',
          TELEGRAM_MODE: 'LONG_POLLING',
        })[key],
    } as unknown as ConfigService<Env, true>;
    const notifications = {
      recordForAdmins: jest.fn().mockResolvedValue(undefined),
      publishDedupeKey: jest.fn().mockResolvedValue(undefined),
    };
    const service = new ChatService(prisma, redis, config, notifications as never);

    await expect(
      service.sendFromWeb('customer-1', 'CUSTOMER', message.content),
    ).resolves.toEqual(message);
    expect(tx.chatMessage.create).toHaveBeenCalledTimes(1);
    expect(messageCreateData).toMatchObject({
      conversationId: 'conversation-1',
      source: 'WEB_CUSTOMER',
      visibility: 'CUSTOMER',
    });
    expect(tx.chatTelegramDelivery.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: [
          expect.objectContaining({
            eventType: 'CREATE_TOPIC',
            conversationId: 'conversation-1',
          }),
        ],
        skipDuplicates: true,
      }),
    );
    expect(deliveryCreateData).toMatchObject({
      eventType: 'SEND_MESSAGE',
      messageId: 'message-1',
    });
    expect(notifications.recordForAdmins).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        type: 'CHAT_MESSAGE',
        dedupeKey: 'chat:message-1:customer-message',
      }),
    );
  });
});
