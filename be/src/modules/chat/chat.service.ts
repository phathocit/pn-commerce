import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomBytes } from 'node:crypto';
import { Env } from 'config/env.config';
import { Prisma } from 'generated/prisma/client';
import { PrismaService } from 'src/infrastructure/database/prisma.service';
import { getEffectivePrice } from 'src/modules/product/product-pricing';
import { RedisService } from 'src/infrastructure/redis/redis.service';
import { NotificationsService } from '../notifications/notifications.service';

const messageSelect = {
  id: true,
  conversationId: true,
  authorId: true,
  senderName: true,
  source: true,
  visibility: true,
  content: true,
  imageStorageKey: true,
  productContext: true,
  batchGroupId: true,
  replyToMessageId: true,
  createdAt: true,
} as const;

@Injectable()
export class ChatService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly config: ConfigService<Env, true>,
    private readonly notifications: NotificationsService,
  ) {}

  guestUserId(token: string) {
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/i.test(token))
      throw new BadRequestException('Phiên chat không hợp lệ. Hãy tải lại trang.');
    return `guest-${createHash('sha256').update(token).digest('hex')}`;
  }

  private guestHash(guestUserId: string) {
    const match = /^guest-([a-f0-9]{64})$/.exec(guestUserId);
    if (!match) throw new BadRequestException('Phiên chat không hợp lệ.');
    return match[1];
  }

  async saveGuestContact(
    guestUserId: string,
    input: { name?: string; phone?: string },
  ) {
    if (
      (input.name !== undefined && typeof input.name !== 'string') ||
      (input.phone !== undefined && typeof input.phone !== 'string')
    ) throw new BadRequestException('Tên hoặc số điện thoại chưa hợp lệ.');
    const name = input.name?.trim();
    const phone = input.phone?.trim();
    if (
      (name !== undefined && (!name || name.length > 100)) ||
      (phone !== undefined && (!/^[-+() 0-9]{7,24}$/.test(phone) || phone.replace(/\D/g, '').length < 7)) ||
      (name === undefined && phone === undefined)
    ) throw new BadRequestException('Tên hoặc số điện thoại chưa hợp lệ.');
    await this.openConversation({ guestSessionHash: this.guestHash(guestUserId) });
    const result = await this.prisma.chatConversation.updateMany({
      where: { guestSessionHash: this.guestHash(guestUserId), status: 'OPEN' },
      data: { ...(name !== undefined ? { guestName: name } : {}), ...(phone !== undefined ? { guestPhone: phone } : {}) },
    });
    if (!result.count) throw new NotFoundException('Chưa có hội thoại để cập nhật.');
    const conversation = await this.prisma.chatConversation.findFirst({
      where: { guestSessionHash: this.guestHash(guestUserId), status: 'OPEN' },
      orderBy: { createdAt: 'desc' },
      select: { id: true, guestName: true, guestPhone: true },
    });
    return { saved: true, ...conversation };
  }

  private async enforceRateLimit(userId: string, role: string, ipAddress?: string) {
    const client = this.redis.getClient();
    const key = `chat:rate:${userId}`;
    const count = await client.incr(key);
    if (count === 1) await client.expire(key, 60);
    if (role === 'GUEST') {
      const ip = ipAddress ?? 'unknown';
      const ipKey = `chat:rate:guest-ip:${createHash('sha256').update(ip).digest('hex')}`;
      const ipCount = await client.incr(ipKey);
      if (ipCount === 1) await client.expire(ipKey, 60);
      if (ipCount > 60)
        throw new HttpException('Có quá nhiều tin nhắn từ mạng này. Vui lòng thử lại sau một phút.', HttpStatus.TOO_MANY_REQUESTS);
    }
    if (count > (role === 'ADMIN' ? 120 : 15))
      throw new HttpException('Bạn gửi tin quá nhanh. Vui lòng thử lại sau một phút.', HttpStatus.TOO_MANY_REQUESTS);
  }

  async reserveGuestSendRate(guestUserId: string, ipAddress?: string) {
    this.guestHash(guestUserId);
    await this.enforceRateLimit(guestUserId, 'GUEST', ipAddress);
  }

  async reserveGuestReadRate(guestUserId: string, ipAddress?: string) {
    const sessionHash = this.guestHash(guestUserId);
    const ipHash = createHash('sha256').update(ipAddress ?? 'unknown').digest('hex');
    const [sessionCount, ipCount] = (await this.redis.getClient().eval(
      `
        local sessionCount = redis.call('INCR', KEYS[1])
        if sessionCount == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
        local ipCount = redis.call('INCR', KEYS[2])
        if ipCount == 1 then redis.call('EXPIRE', KEYS[2], ARGV[1]) end
        return { sessionCount, ipCount }
      `,
      2,
      `chat:read-rate:guest:${sessionHash}`,
      `chat:read-rate:guest-ip:${ipHash}`,
      '60',
    )) as [number, number];
    if (Number(sessionCount) > 120 || Number(ipCount) > 600)
      throw new HttpException(
        'Có quá nhiều yêu cầu tải lịch sử chat. Vui lòng thử lại sau một phút.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
  }

  async getMine(userId: string) {
    const conversation = await this.openConversation({ customerId: userId });
    return { id: conversation.id, status: conversation.status, createdAt: conversation.createdAt };
  }

  private async openConversation(owner: { customerId: string } | { guestSessionHash: string }) {
    const where = { ...owner, status: 'OPEN' as const };
    const current = await this.prisma.chatConversation.findFirst({ where, orderBy: { createdAt: 'desc' } });
    if (current) return current;
    const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const previous = await this.prisma.chatConversation.findFirst({
      where: { ...owner, status: 'CLOSED', updatedAt: { gte: cutoff } },
      orderBy: { updatedAt: 'desc' },
      select: { shoppingContext: true, shoppingContextAt: true, id: true },
    });
    let shoppingContext = previous?.shoppingContextAt && previous.shoppingContextAt >= cutoff ? previous.shoppingContext ?? undefined : undefined;
    let shoppingContextAt = shoppingContext ? previous?.shoppingContextAt ?? undefined : undefined;
    if (!shoppingContext && previous) {
      const recentContexts = await this.prisma.chatMessage.findMany({
        where: { conversationId: previous.id, createdAt: { gte: cutoff } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 20,
        select: { productContext: true, createdAt: true },
      });
      const recentContext = recentContexts.find((message) => message.productContext != null);
      if (recentContext?.productContext) {
        shoppingContext = recentContext.productContext;
        shoppingContextAt = recentContext.createdAt;
      }
    }
    try {
      return await this.prisma.chatConversation.create({ data: {
        ...owner,
        ...(shoppingContext ? { shoppingContext, shoppingContextAt } : {}),
      } });
    } catch (error) {
      if (!(error && typeof error === 'object' && 'code' in error && error.code === 'P2002')) throw error;
      const raced = await this.prisma.chatConversation.findFirst({ where, orderBy: { createdAt: 'desc' } });
      if (raced) return raced;
      throw error;
    }
  }

  async listMessages(
    userId: string,
    role: string,
    conversationId?: string,
    before?: string,
  ) {
    if (role === 'ADMIN' && !conversationId)
      throw new NotFoundException('Không tìm thấy hội thoại.');
    const conversation =
      role === 'ADMIN'
        ? await this.prisma.chatConversation.findUnique({
            where: { id: conversationId },
            select: { id: true },
          })
        : await this.prisma.chatConversation.findFirst({
            where: { ...(role === 'GUEST' ? { guestSessionHash: this.guestHash(userId) } : { customerId: userId }), status: 'OPEN' },
            orderBy: { createdAt: 'desc' },
            select: { id: true, ...(role === 'GUEST' ? { guestName: true, guestPhone: true } : {}) },
          });
    if (!conversation)
      return { conversation: null, messages: [], hasMore: false };
    if (role === 'ADMIN')
      await this.prisma.chatConversation.update({
        where: { id: conversation.id },
        data: { adminReadAt: new Date() },
      });
    else
      await this.prisma.chatConversation.update({
        where: { id: conversation.id },
        data: { customerReadAt: new Date() },
      });
    const cursor = before
      ? await this.prisma.chatMessage.findFirst({
          where: {
            id: before,
            conversationId: conversation.id,
            ...(role === 'ADMIN' ? {} : { visibility: 'CUSTOMER' }),
          },
          select: { id: true, createdAt: true },
        })
      : null;
    if (before && !cursor)
      throw new BadRequestException('Mốc lịch sử không hợp lệ.');
    const page = await this.prisma.chatMessage.findMany({
      where: {
        conversationId: conversation.id,
        ...(role === 'ADMIN' ? {} : { visibility: 'CUSTOMER' }),
        ...(cursor
          ? {
              OR: [
                { createdAt: { lt: cursor.createdAt } },
                { createdAt: cursor.createdAt, id: { lt: cursor.id } },
              ],
            }
          : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 81,
      select: messageSelect,
    });
    const hasMore = page.length > 80;
    return { conversation, messages: page.slice(0, 80).reverse(), hasMore };
  }

  async listConversations(search?: string, status?: string) {
    const normalizedSearch = search?.trim().slice(0, 100);
    const conversations = await this.prisma.chatConversation.findMany({
      where: {
        ...(status === 'OPEN' || status === 'CLOSED' ? { status } : {}),
        ...(normalizedSearch
          ? {
              OR: [
                { customer: { fullName: { contains: normalizedSearch, mode: 'insensitive' } } },
                { customer: { email: { contains: normalizedSearch, mode: 'insensitive' } } },
                { guestName: { contains: normalizedSearch, mode: 'insensitive' } },
                { guestPhone: { contains: normalizedSearch, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: [{ lastMessageAt: 'desc' }, { updatedAt: 'desc' }],
      take: 100,
      select: {
        id: true,
        status: true,
        controlMode: true,
        assignmentStatus: true,
        assignedAdminId: true,
        assignedAdmin: { select: { id: true, fullName: true } },
        pendingAssigneeId: true,
        pendingAssignee: { select: { id: true, fullName: true } },
        waitingSince: true,
        lastMessageAt: true,
        adminReadAt: true,
        customer: { select: { id: true, fullName: true, email: true, phone: true } },
        guestName: true,
        guestPhone: true,
        messages: {
          where: { visibility: 'CUSTOMER' },
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: {
            content: true,
            senderName: true,
            source: true,
            createdAt: true,
            visibility: true,
          },
        },
      },
    });
    const latestCustomerMessages = conversations.length
      ? await this.prisma.chatMessage.findMany({
          where: {
            conversationId: { in: conversations.map((item) => item.id) },
            visibility: 'CUSTOMER',
            source: 'WEB_CUSTOMER',
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: { conversationId: true, createdAt: true },
        })
      : [];
    const latestCustomerMessageAt = new Map<string, Date>();
    for (const message of latestCustomerMessages) {
      if (!latestCustomerMessageAt.has(message.conversationId))
        latestCustomerMessageAt.set(message.conversationId, message.createdAt);
    }
    return conversations.map((item) => ({
      ...item,
      unread: Boolean(
        latestCustomerMessageAt.get(item.id) &&
        (!item.adminReadAt || latestCustomerMessageAt.get(item.id)! > item.adminReadAt),
      ),
    }));
  }

  async sendFromWeb(
    userId: string,
    role: string,
    rawContent: string,
    conversationId?: string,
    imageStorageKey?: string,
    productContext?: Prisma.InputJsonObject,
    ipAddress?: string,
    rateLimitReserved = false,
    batchGroupId?: string,
  ) {
    if (
      batchGroupId !== undefined &&
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        batchGroupId,
      )
    )
      throw new BadRequestException('Nhóm tin nhắn không hợp lệ.');
    if (typeof rawContent !== 'string')
      throw new BadRequestException('Tin nhắn không hợp lệ.');
    const content = rawContent.trim();
    const validImageKey =
      typeof imageStorageKey === 'string' &&
      imageStorageKey.startsWith(`chat/${userId}/`) &&
      /^chat\/[a-zA-Z0-9_-]+\/[a-f0-9-]+\.webp$/i.test(imageStorageKey);
    if (
      (imageStorageKey && !validImageKey) ||
      (!content && !validImageKey) ||
      content.length > 3500
    )
      throw new BadRequestException('Tin nhắn hoặc ảnh đính kèm không hợp lệ.');
    const messageContent = content || 'Đã gửi một hình ảnh.';
    if (!rateLimitReserved) await this.enforceRateLimit(userId, role, ipAddress);
    const client = this.redis.getClient();
    if (role === 'GUEST' && content) {
      const fingerprint = createHash('sha256')
        .update(content)
        .update('\0')
        .update(imageStorageKey ?? '')
        .digest('hex');
      const firstSend = await client.set(`chat:duplicate:${userId}:${fingerprint}`, '1', 'EX', 5, 'NX');
      if (!firstSend)
        throw new HttpException('Tin nhắn giống vừa gửi. Vui lòng chờ một chút.', HttpStatus.CONFLICT);
    }

    let conversationIdToUse: string;
    let authorName: string | undefined;
    if (role === 'ADMIN') {
      if (!conversationId)
        throw new NotFoundException('Không tìm thấy hội thoại.');
      const conversation = await this.prisma.chatConversation.findUnique({
        where: { id: conversationId },
        select: { id: true },
      });
      if (!conversation)
        throw new NotFoundException('Không tìm thấy hội thoại.');
      conversationIdToUse = conversation.id;
    } else {
      const conversation = await this.openConversation(role === 'GUEST'
        ? { guestSessionHash: this.guestHash(userId) }
        : { customerId: userId });
      conversationIdToUse = conversation.id;
      if (role === 'GUEST') authorName = conversation.guestName ?? 'Khách vãng lai';
    }
    const author = role === 'GUEST' ? null : await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        fullName: true,
        status: true,
        deletedAt: true,
        role: { select: { roleName: true } },
      },
    });
    if (role !== 'GUEST' && (
      !author ||
      author.status !== 'ACTIVE' ||
      author.deletedAt ||
      author.role.roleName !== role
    ))
      throw new ForbiddenException('Tài khoản không hợp lệ.');
    if (role !== 'GUEST') authorName = author!.fullName;
    const message = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM chat_conversations WHERE id = ${conversationIdToUse} FOR UPDATE`;
      let current = await tx.chatConversation.findUnique({ where: { id: conversationIdToUse }, select: {
        id: true, status: true, controlMode: true, assignmentStatus: true, assignedAdminId: true,
        controlVersion: true, shoppingContext: true, shoppingContextAt: true, guestName: true, guestPhone: true,
      } });
      if (!current) throw new NotFoundException('Không tìm thấy hội thoại.');
      if (role === 'ADMIN') {
        if (current.status !== 'OPEN') throw new ConflictException('Hội thoại đã đóng.');
        if (current.assignedAdminId !== userId) throw new ForbiddenException('Chỉ nhân viên đang phụ trách mới được gửi tin. Hãy nhận hoặc tiếp nhận hội thoại trước.');
        if (current.controlMode === 'AI_ACTIVE') throw new ConflictException('AI đang phụ trách. Chuyển sang Human Active + AI gợi ý trước khi gửi tin.');
      } else if (current.status === 'CLOSED') {
        const owner = role === 'GUEST' ? { guestSessionHash: this.guestHash(userId) } : { customerId: userId };
        current = await tx.chatConversation.findFirst({
          where: { ...owner, status: 'OPEN' }, orderBy: { createdAt: 'desc' }, select: {
            id: true, status: true, controlMode: true, assignmentStatus: true, assignedAdminId: true,
            controlVersion: true, shoppingContext: true, shoppingContextAt: true, guestName: true, guestPhone: true,
          },
        });
        if (!current) {
          const old = await tx.chatConversation.findUnique({ where: { id: conversationIdToUse }, select: { shoppingContext: true, shoppingContextAt: true } });
          const validContext = old?.shoppingContextAt && old.shoppingContextAt >= new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
          const created = await tx.chatConversation.create({ data: {
            ...owner,
            ...(old?.shoppingContext && validContext ? { shoppingContext: old.shoppingContext, shoppingContextAt: old.shoppingContextAt } : {}),
          }, select: {
            id: true, status: true, controlMode: true, assignmentStatus: true, assignedAdminId: true,
            controlVersion: true, shoppingContext: true, shoppingContextAt: true, guestName: true, guestPhone: true,
          } });
          current = created;
        }
        conversationIdToUse = current.id;
        await tx.$queryRaw`SELECT id FROM chat_conversations WHERE id = ${conversationIdToUse} FOR UPDATE`;
      }
      const created = await tx.chatMessage.create({
        data: {
          conversationId: conversationIdToUse,
          authorId: role === 'GUEST' ? null : userId,
          senderName: authorName!,
          source: role === 'ADMIN' ? 'WEB_ADMIN' : 'WEB_CUSTOMER',
          visibility: 'CUSTOMER',
          content: messageContent,
          imageStorageKey: validImageKey ? imageStorageKey : null,
          ...(batchGroupId ? { batchGroupId } : {}),
          productContext: productContext ?? Prisma.DbNull,
        },
        select: messageSelect,
      });
      if (role === 'CUSTOMER' || role === 'GUEST') {
        await this.notifications.recordForAdmins(tx, {
          type: 'CHAT_MESSAGE',
          title: `Tin nhắn mới từ ${created.senderName}`,
          body: created.content.replace(/\s+/g, ' ').trim().slice(0, 180),
          href: `/admin/chat?conversationId=${encodeURIComponent(created.conversationId)}`,
          dedupeKey: `chat:${created.id}:customer-message`,
        });
      }
      await tx.chatConversation.update({
        where: { id: conversationIdToUse },
        data: {
          lastMessageAt: created.createdAt,
          ...(productContext ? { shoppingContext: productContext, shoppingContextAt: created.createdAt } : {}),
          ...(role === 'ADMIN' ? { controlVersion: { increment: 1 } } : {}),
        },
      });
      const telegramSettings = await tx.chatTelegramSettings.findUnique({
        where: { id: 'default' },
        select: { enabled: true, groupChatId: true },
      });
      if (telegramSettings?.enabled) {
        const current = await tx.chatConversation.findUnique({
          where: { id: conversationIdToUse },
          select: { telegramThreadId: true },
        });
        if (current && current.telegramThreadId === null) {
          await tx.chatTelegramDelivery.createMany({
            data: [
              {
                dedupeKey: `topic:${conversationIdToUse}:${telegramSettings.groupChatId}`,
                eventType: 'CREATE_TOPIC',
                conversationId: conversationIdToUse,
              },
            ],
            skipDuplicates: true,
          });
        }
        await tx.chatTelegramDelivery.create({
          data: {
            dedupeKey: `message:${created.id}`,
            eventType: 'SEND_MESSAGE',
            conversationId: conversationIdToUse,
            messageId: created.id,
          },
        });
      }
      return created;
    });
    if (role === 'CUSTOMER' || role === 'GUEST') {
      void this.notifications
        .publishDedupeKey(`chat:${message.id}:customer-message`)
        .catch(() => undefined);
    }
    return message;
  }

  private async productContext(productId: string, variantId?: string): Promise<Prisma.InputJsonObject> {
    if (typeof productId !== 'string' || !productId || productId.length > 100 || (variantId !== undefined && (typeof variantId !== 'string' || variantId.length > 100)))
      throw new BadRequestException('Sản phẩm hoặc phiên bản không hợp lệ.');
    const product = await this.prisma.product.findFirst({
      where: { id: productId, status: 'PUBLISHED', deletedAt: null },
      select: {
        id: true,
        name: true,
        slug: true,
        images: { orderBy: { sortOrder: 'asc' }, take: 1, select: { storageKey: true } },
        variants: {
          where: { deletedAt: null, status: 'ACTIVE' },
          select: {
            id: true,
            sku: true,
            price: true,
            salePrice: true,
            discounts: true,
            pricingMode: true,
            inventoryMode: true,
            inventories: { select: { quantity: true, reservedQuantity: true } },
            optionValues: {
              select: { value: { select: { value: true, option: { select: { name: true } } } } },
            },
          },
        },
      },
    });
    if (!product) throw new NotFoundException('Không tìm thấy sản phẩm.');
    const variant = variantId
      ? product.variants.find((item) => item.id === variantId)
      : product.variants.length === 1 ? product.variants[0] : null;
    if (variantId && !variant)
      throw new BadRequestException('Phiên bản không thuộc sản phẩm này.');
    const variantLabel = variant?.optionValues.length
      ? variant.optionValues
          .map(({ value }) => `${value.option.name}: ${value.value}`)
          .join(' · ')
      : variant?.sku ?? null;
    return {
      productId: product.id,
      name: product.name,
      slug: product.slug,
      imageStorageKey: product.images[0]?.storageKey ?? null,
      variantId: variant?.id ?? null,
      variantLabel,
      variantPrice: variant?.pricingMode === 'FIXED' ? getEffectivePrice(variant)?.toString() ?? null : null,
      ...(variant && variant.price != null && getEffectivePrice(variant)! < Number(variant.price) ? { variantComparePrice: variant.price.toString() } : {}),
      inventoryMode: variant?.inventoryMode ?? null,
      availableQuantity: variant?.inventoryMode === 'TRACKED'
        ? variant.inventories.reduce((total, inventory) => total + Math.max(0, inventory.quantity - inventory.reservedQuantity), 0)
        : null,
    };
  }

  async sendAdminProduct(
    userId: string,
    conversationId: string,
    productId: string,
    variantId?: string,
    batchGroupId?: string,
  ) {
    const context = await this.productContext(productId, variantId);
    return this.sendFromWeb(
      userId,
      'ADMIN',
      'Mời bạn tham khảo sản phẩm này.',
      conversationId,
      undefined,
      context,
      undefined,
      false,
      batchGroupId,
    );
  }

  async sendProductAdvice(userId: string, productId: string, variantId?: string, role = 'CUSTOMER', ipAddress?: string, rateLimitReserved = false) {
    const context = await this.productContext(productId, variantId);
    const productName = context.name as string;
    const variantLabel = context.variantLabel as string | null;
    return this.sendFromWeb(
      userId,
      role,
      `Khách muốn được tư vấn sản phẩm: ${productName}${variantLabel ? ` · ${variantLabel}` : ''}`,
      undefined,
      undefined,
      context,
      ipAddress,
      rateLimitReserved,
    );
  }

  async setStatus(conversationId: string, status: 'OPEN' | 'CLOSED', adminId?: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM chat_conversations WHERE id = ${conversationId} FOR UPDATE`;
      const before = await tx.chatConversation.findUnique({ where: { id: conversationId }, select: { status: true, controlVersion: true } });
      if (!before) throw new NotFoundException('Không tìm thấy hội thoại.');
      const saved = await tx.chatConversation.update({ where: { id: conversationId }, data: { status, controlVersion: { increment: 1 }, ...(status === 'CLOSED' ? { pendingAssigneeId: null, transferRequestedAt: null } : {}) }, select: { id: true, status: true, controlMode: true, assignmentStatus: true, assignedAdminId: true, controlVersion: true } });
      if (adminId) await tx.auditLog.create({ data: { userId: adminId, action: 'CHAT_LIFECYCLE_CHANGED', resourceType: 'CHAT', resourceId: conversationId, before: { status: before.status, controlVersion: before.controlVersion }, after: { status: saved.status, controlVersion: saved.controlVersion } } });
      return saved;
    });
  }

  async listChatAdmins() {
    return this.prisma.user.findMany({ where: { status: 'ACTIVE', deletedAt: null, role: { roleName: 'ADMIN' } }, select: { id: true, fullName: true, email: true }, orderBy: { fullName: 'asc' } });
  }

  private async lockConversation(tx: Prisma.TransactionClient, id: string) {
    await tx.$queryRaw`SELECT id FROM chat_conversations WHERE id = ${id} FOR UPDATE`;
    const conversation = await tx.chatConversation.findUnique({ where: { id } });
    if (!conversation) throw new NotFoundException('Không tìm thấy hội thoại.');
    if (conversation.status !== 'OPEN') throw new ConflictException('Hội thoại đã đóng.');
    return conversation;
  }

  async claimConversation(conversationId: string, adminId: string) {
    return this.prisma.$transaction(async (tx) => {
      const current = await this.lockConversation(tx, conversationId);
      if (current.assignmentStatus === 'ASSIGNED') {
        if (current.assignedAdminId === adminId) return this.adminConversationState(tx, conversationId);
        throw new ConflictException('Hội thoại đã có nhân viên phụ trách.');
      }
      const before = { controlMode: current.controlMode, assignmentStatus: current.assignmentStatus, assignedAdminId: current.assignedAdminId, controlVersion: current.controlVersion };
      const saved = await tx.chatConversation.update({ where: { id: conversationId }, data: { controlMode: 'AI_ASSIST', assignmentStatus: 'ASSIGNED', assignedAdminId: adminId, pendingAssigneeId: null, transferRequestedAt: null, waitingSince: null, waitAlertedAt: null, controlVersion: { increment: 1 } } });
      await tx.auditLog.create({ data: { userId: adminId, action: 'CHAT_CLAIMED', resourceType: 'CHAT', resourceId: conversationId, before, after: { controlMode: saved.controlMode, assignmentStatus: saved.assignmentStatus, assignedAdminId: saved.assignedAdminId, controlVersion: saved.controlVersion } } });
      return this.adminConversationState(tx, conversationId);
    });
  }

  private async adminConversationState(tx: Prisma.TransactionClient, id: string) {
    return tx.chatConversation.findUnique({ where: { id }, select: { id: true, status: true, controlMode: true, assignmentStatus: true, assignedAdminId: true, assignedAdmin: { select: { id: true, fullName: true } }, pendingAssigneeId: true, pendingAssignee: { select: { id: true, fullName: true } }, waitingSince: true, controlVersion: true } });
  }

  async setControlMode(conversationId: string, adminId: string, mode: 'AI_ACTIVE' | 'AI_ASSIST') {
    return this.prisma.$transaction(async (tx) => {
      const current = await this.lockConversation(tx, conversationId);
      if (mode === current.controlMode) {
        if (mode !== 'AI_ASSIST' || current.assignmentStatus === 'ASSIGNED') return this.adminConversationState(tx, conversationId);
        const claimed = await tx.chatConversation.update({ where: { id: conversationId }, data: { assignmentStatus: 'ASSIGNED', assignedAdminId: adminId, waitingSince: null, waitAlertedAt: null, controlVersion: { increment: 1 } } });
        await tx.auditLog.create({ data: { userId: adminId, action: 'CHAT_CLAIMED', resourceType: 'CHAT', resourceId: conversationId, before: { controlMode: current.controlMode, assignmentStatus: current.assignmentStatus, assignedAdminId: current.assignedAdminId, controlVersion: current.controlVersion }, after: { controlMode: claimed.controlMode, assignmentStatus: claimed.assignmentStatus, assignedAdminId: claimed.assignedAdminId, controlVersion: claimed.controlVersion } } });
        return this.adminConversationState(tx, conversationId);
      }
      if (current.assignmentStatus === 'ASSIGNED' && current.assignedAdminId !== adminId) throw new ForbiddenException('Hội thoại do quản trị viên khác phụ trách; bạn chỉ có thể xem.');
      const takeOwnership = mode !== 'AI_ACTIVE' && current.assignmentStatus !== 'ASSIGNED';
      const releaseOwnership = mode === 'AI_ACTIVE' && (current.assignmentStatus === 'WAITING' || (current.assignmentStatus === 'ASSIGNED' && current.assignedAdminId === adminId));
      const saved = await tx.chatConversation.update({ where: { id: conversationId }, data: {
        controlMode: mode,
        ...(takeOwnership ? { assignmentStatus: 'ASSIGNED', assignedAdminId: adminId, waitingSince: null, waitAlertedAt: null } : {}),
        ...(releaseOwnership ? { assignmentStatus: 'UNASSIGNED', assignedAdminId: null, pendingAssigneeId: null, transferRequestedAt: null, waitingSince: null, waitAlertedAt: null } : {}),
        controlVersion: { increment: 1 },
      } });
      await tx.auditLog.create({ data: { userId: adminId, action: 'CHAT_CONTROL_MODE_CHANGED', resourceType: 'CHAT', resourceId: conversationId, before: { controlMode: current.controlMode, controlVersion: current.controlVersion }, after: { controlMode: saved.controlMode, controlVersion: saved.controlVersion } } });
      return this.adminConversationState(tx, conversationId);
    });
  }

  async requestTransfer(conversationId: string, adminId: string, targetAdminId: string) {
    if (adminId === targetAdminId) throw new BadRequestException('Không thể chuyển giao cho chính mình.');
    const target = await this.prisma.user.findFirst({ where: { id: targetAdminId, status: 'ACTIVE', deletedAt: null, role: { roleName: 'ADMIN' } }, select: { id: true } });
    if (!target) throw new NotFoundException('Không tìm thấy nhân viên nhận chuyển giao.');
    const result = await this.prisma.$transaction(async (tx) => {
      const current = await this.lockConversation(tx, conversationId);
      if (current.assignedAdminId !== adminId) throw new ForbiddenException('Chỉ nhân viên đang phụ trách mới được chuyển giao.');
      if (current.pendingAssigneeId) throw new ConflictException('Đã có yêu cầu chuyển giao đang chờ xác nhận.');
      const saved = await tx.chatConversation.update({ where: { id: conversationId }, data: { pendingAssigneeId: targetAdminId, transferRequestedAt: new Date(), controlVersion: { increment: 1 } } });
      await tx.auditLog.create({ data: { userId: adminId, action: 'CHAT_TRANSFER_REQUESTED', resourceType: 'CHAT', resourceId: conversationId, before: { assignedAdminId: current.assignedAdminId }, after: { assignedAdminId: saved.assignedAdminId, pendingAssigneeId: targetAdminId, controlVersion: saved.controlVersion } } });
      return { state: await this.adminConversationState(tx, conversationId), controlVersion: saved.controlVersion };
    });
    const dedupeKey = `chat:transfer:${conversationId}:${targetAdminId}:${result.controlVersion}`;
    const count = await this.prisma.$transaction((tx) => this.notifications.recordForAdmin(tx, targetAdminId, {
      type: 'CHAT_TRANSFER', title: 'Yêu cầu nhận chuyển giao hội thoại', body: 'Nhân viên phụ trách đang chờ bạn xác nhận bàn giao.',
      href: `/admin/chat?conversationId=${encodeURIComponent(conversationId)}`, dedupeKey,
    }));
    if (count) await this.notifications.publishDedupeKey(dedupeKey);
    return result.state;
  }

  async acceptTransfer(conversationId: string, adminId: string) {
    return this.prisma.$transaction(async (tx) => {
      const current = await this.lockConversation(tx, conversationId);
      if (current.pendingAssigneeId !== adminId) throw new ForbiddenException('Bạn không phải nhân viên được yêu cầu nhận chuyển giao.');
      const saved = await tx.chatConversation.update({ where: { id: conversationId }, data: { assignedAdminId: adminId, pendingAssigneeId: null, transferRequestedAt: null, assignmentStatus: 'ASSIGNED', controlMode: 'AI_ASSIST', controlVersion: { increment: 1 } } });
      await tx.auditLog.create({ data: { userId: adminId, action: 'CHAT_TRANSFER_ACCEPTED', resourceType: 'CHAT', resourceId: conversationId, before: { assignedAdminId: current.assignedAdminId, pendingAssigneeId: current.pendingAssigneeId }, after: { assignedAdminId: saved.assignedAdminId, pendingAssigneeId: null, controlVersion: saved.controlVersion } } });
      return this.adminConversationState(tx, conversationId);
    });
  }

  async cancelTransfer(conversationId: string, adminId: string) {
    return this.prisma.$transaction(async (tx) => {
      const current = await this.lockConversation(tx, conversationId);
      if (current.assignedAdminId !== adminId) throw new ForbiddenException('Chỉ nhân viên đang phụ trách mới được hủy yêu cầu chuyển giao.');
      const saved = await tx.chatConversation.update({ where: { id: conversationId }, data: { pendingAssigneeId: null, transferRequestedAt: null, controlVersion: { increment: 1 } } });
      await tx.auditLog.create({ data: { userId: adminId, action: 'CHAT_TRANSFER_CANCELLED', resourceType: 'CHAT', resourceId: conversationId, before: { pendingAssigneeId: current.pendingAssigneeId }, after: { pendingAssigneeId: null, controlVersion: saved.controlVersion } } });
      return this.adminConversationState(tx, conversationId);
    });
  }

  async handoffToHuman(conversationId: string, messageId: string, expectedVersion: number, answer: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM chat_conversations WHERE id = ${conversationId} FOR UPDATE`;
      const current = await tx.chatConversation.findUnique({ where: { id: conversationId }, select: { controlMode: true, controlVersion: true, status: true, lastAiTriggerMessageId: true } });
      if (!current || current.status !== 'OPEN' || current.controlMode !== 'AI_ACTIVE' || current.controlVersion !== expectedVersion || current.lastAiTriggerMessageId === messageId) return null;
      const latest = await tx.chatMessage.findFirst({ where: { conversationId, visibility: 'CUSTOMER', source: 'WEB_CUSTOMER' }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { id: true } });
      const trigger = await tx.chatMessage.findFirst({ where: { conversationId, source: 'WEB_CUSTOMER', visibility: 'CUSTOMER' }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { id: true } });
      if (!latest || latest.id !== messageId || trigger?.id !== messageId) return null;
      await tx.chatConversation.update({ where: { id: conversationId }, data: { controlMode: 'AI_ASSIST', assignmentStatus: 'WAITING', assignedAdminId: null, waitingSince: new Date(), waitAlertedAt: null, lastAiTriggerMessageId: messageId, controlVersion: { increment: 1 } } });
      const message = await tx.chatMessage.create({ data: { conversationId, senderName: 'PNTECH AI', source: 'AI_ASSISTANT', visibility: 'CUSTOMER', content: answer, productContext: Prisma.DbNull }, select: messageSelect });
      await tx.chatConversation.update({ where: { id: conversationId }, data: { lastMessageAt: message.createdAt } });
      await tx.auditLog.create({ data: { action: 'CHAT_AI_HANDOFF', resourceType: 'CHAT', resourceId: conversationId, before: { controlMode: 'AI_ACTIVE', controlVersion: current.controlVersion }, after: { controlMode: 'AI_ASSIST', assignmentStatus: 'WAITING', controlVersion: current.controlVersion + 1 } } });
      return { message, state: await this.adminConversationState(tx, conversationId) };
    });
  }

  async notifyAssignedAdminOffline(adminId: string) {
    const assignedCount = await this.prisma.chatConversation.count({
      where: {
        status: 'OPEN',
        assignmentStatus: 'ASSIGNED',
        assignedAdminId: adminId,
      },
    });
    if (!assignedCount) return;

    const redis = this.redis.getClient();
    const cooldownKey = `chat:staff-offline-notification:${adminId}`;
    const acquired = await redis.set(cooldownKey, '1', 'EX', 300, 'NX');
    if (acquired !== 'OK') return;

    try {
      const dedupeKey = `chat:staff-offline:${adminId}:${Date.now()}:${randomBytes(4).toString('hex')}`;
      const created = await this.prisma.$transaction((tx) =>
        this.notifications.recordForAdmins(tx, {
          type: 'CHAT_STAFF_OFFLINE',
          title: 'Nhân viên chat mất kết nối',
          body: `${assignedCount} hội thoại đang được giữ cho nhân viên phụ trách và có thể tiếp tục khi họ kết nối lại.`,
          href: '/admin/chat',
          dedupeKey,
        }),
      );
      if (created) void this.notifications.publishDedupeKey(dedupeKey);
    } catch (error) {
      await redis.del(cooldownKey).catch(() => 0);
      throw error;
    }
  }

  async customerForConversation(conversationId: string) {
    const conversation = await this.prisma.chatConversation.findUnique({
      where: { id: conversationId },
      select: { customerId: true },
    });
    if (!conversation) throw new NotFoundException('Không tìm thấy hội thoại.');
    return conversation.customerId;
  }

  async recipientForConversation(conversationId: string) {
    const conversation = await this.prisma.chatConversation.findUnique({
      where: { id: conversationId },
      select: { customerId: true, guestSessionHash: true },
    });
    if (!conversation) throw new NotFoundException('Không tìm thấy hội thoại.');
    return conversation;
  }

  async getGuestMessageImage(messageId: string, guestUserId: string) {
    const message = await this.prisma.chatMessage.findUnique({
      where: { id: messageId },
      select: {
        imageStorageKey: true,
        visibility: true,
        conversation: { select: { guestSessionHash: true } },
      },
    });
    if (
      !message?.imageStorageKey ||
      message.visibility !== 'CUSTOMER' ||
      message.conversation.guestSessionHash !== this.guestHash(guestUserId)
    ) throw new NotFoundException('Không tìm thấy ảnh trong hội thoại.');
    return message.imageStorageKey;
  }

  async getMessageImageForUser(messageId: string, userId: string, role: string) {
    const message = await this.prisma.chatMessage.findUnique({
      where: { id: messageId },
      select: {
        imageStorageKey: true,
        visibility: true,
        conversation: { select: { customerId: true } },
      },
    });
    if (
      !message?.imageStorageKey ||
      message.visibility !== 'CUSTOMER' ||
      (role === 'CUSTOMER' && message.conversation.customerId !== userId) ||
      (role !== 'CUSTOMER' && role !== 'ADMIN')
    )
      throw new NotFoundException('Không tìm thấy ảnh trong hội thoại.');
    return message.imageStorageKey;
  }

  async assertCustomerRole(userId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, status: 'ACTIVE', deletedAt: null },
      select: { role: { select: { roleName: true } } },
    });
    if (user?.role.roleName !== 'CUSTOMER') throw new ForbiddenException();
  }

  async assertAdminRole(userId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, status: 'ACTIVE', deletedAt: null },
      select: { role: { select: { roleName: true } } },
    });
    if (user?.role.roleName !== 'ADMIN') throw new ForbiddenException();
  }

  async createTelegramLinkCode(userId: string) {
    const code = randomBytes(5).toString('hex').toUpperCase();
    const codeHash = createHash('sha256').update(code).digest('hex');
    await this.prisma.$transaction([
      this.prisma.chatTelegramLinkCode.deleteMany({ where: { userId } }),
      this.prisma.chatTelegramLinkCode.create({
        data: {
          userId,
          codeHash,
          expiresAt: new Date(Date.now() + 10 * 60_000),
        },
      }),
    ]);
    return {
      code,
      expiresInSeconds: 600,
      instruction: 'Mở chat riêng với bot Telegram và gửi /link kèm mã này.',
    };
  }

  async telegramLinkStatus(userId: string, enabled: boolean) {
    const link = await this.prisma.chatTelegramAdminLink.findUnique({
      where: { userId },
      select: { telegramUserId: true, createdAt: true },
    });
    const [pendingDeliveries, failedDeliveries] = await Promise.all([
      this.prisma.chatTelegramDelivery.count({ where: { status: 'PENDING' } }),
      this.prisma.chatTelegramDelivery.count({ where: { status: 'FAILED' } }),
    ]);
    return {
      linked: Boolean(link),
      telegramUserId: link?.telegramUserId ?? null,
      linkedAt: link?.createdAt ?? null,
      enabled,
      pendingDeliveries,
      failedDeliveries,
    };
  }

  async retryFailedTelegramDeliveries() {
    const result = await this.prisma.chatTelegramDelivery.updateMany({
      where: { status: 'FAILED' },
      data: {
        status: 'PENDING',
        attempts: 0,
        availableAt: new Date(),
        processedAt: null,
        lastError: null,
      },
    });
    return { retried: result.count };
  }
}
