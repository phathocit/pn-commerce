import { Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createDecipheriv } from 'node:crypto';
import { PrismaService } from 'src/infrastructure/database/prisma.service';
import { Prisma } from 'generated/prisma/client';
import { Env } from 'config/env.config';
import { NotificationsGateway } from './notifications.gateway';

export type AdminNotificationInput = {
  type: 'ORDER_CREATED' | 'CHAT_MESSAGE' | 'CHAT_WAITING' | 'CHAT_STAFF_OFFLINE' | 'CHAT_TRANSFER' | 'SHIPMENT_STATUS' | 'PAYMENT_SUCCESS' | 'PAYMENT_REVIEW' | 'ORDER_ISSUE' | 'LOW_STOCK' | 'CONSULTATION_REQUEST' | 'PRODUCT_REVIEW';
  title: string;
  body: string;
  href: string;
  dedupeKey: string;
};

type TelegramTopicKey = 'CONSULTATIONS' | 'ORDERS' | 'PAYMENTS' | 'SHIPPING' | 'SYSTEM' | 'REVIEWS';
type TelegramTopicField = 'consultationsThreadId' | 'ordersThreadId' | 'paymentsThreadId' | 'shippingThreadId' | 'systemThreadId' | 'reviewsThreadId';

const topicField: Record<TelegramTopicKey, TelegramTopicField> = {
  CONSULTATIONS: 'consultationsThreadId', ORDERS: 'ordersThreadId', PAYMENTS: 'paymentsThreadId',
  SHIPPING: 'shippingThreadId', SYSTEM: 'systemThreadId', REVIEWS: 'reviewsThreadId',
};
const topicLabel: Record<TelegramTopicKey, string> = {
  CONSULTATIONS: 'Yêu cầu tư vấn', ORDERS: 'Đơn hàng', PAYMENTS: 'Thanh toán VNPay',
  SHIPPING: 'Vận chuyển', SYSTEM: 'Tồn kho & hệ thống', REVIEWS: 'Đánh giá sản phẩm',
};

@Injectable()
export class NotificationsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationsService.name);
  private telegramWorkerRunning = false;
  private telegramTimer?: ReturnType<typeof setInterval>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: NotificationsGateway,
    private readonly config: ConfigService<Env, true>,
  ) {}

  onModuleInit() {
    this.telegramTimer = setInterval(() => void this.processTelegramDeliveries(), 4000);
    this.telegramTimer.unref?.();
    void this.processTelegramDeliveries();
  }

  onModuleDestroy() {
    if (this.telegramTimer) clearInterval(this.telegramTimer);
  }

  async recordForAdmins(
    tx: Prisma.TransactionClient,
    input: AdminNotificationInput,
  ) {
    const admins = await tx.user.findMany({
      where: { status: 'ACTIVE', deletedAt: null, role: { roleName: 'ADMIN' } },
      select: { id: true },
    });
    if (!admins.length) return 0;
    const result = await tx.adminNotification.createMany({
      data: admins.map((admin) => ({ recipientId: admin.id, ...input })),
      skipDuplicates: true,
    });
    if (result.count) {
      await this.enqueueTelegram(tx, input, input.dedupeKey);
    }
    return result.count;
  }

  async recordForAdmin(tx: Prisma.TransactionClient, recipientId: string, input: AdminNotificationInput) {
    const result = await tx.adminNotification.createMany({ data: [{ recipientId, ...input }], skipDuplicates: true });
    return result.count;
  }

  async updateOrderReminderForAdmins(
    tx: Prisma.TransactionClient,
    input: AdminNotificationInput,
    telegramDedupeKey: string,
  ) {
    const admins = await tx.user.findMany({
      where: { status: 'ACTIVE', deletedAt: null, role: { roleName: 'ADMIN' } },
      select: { id: true },
    });
    if (!admins.length) return 0;

    await tx.adminNotification.createMany({
      data: admins.map((admin) => ({ recipientId: admin.id, ...input })),
      skipDuplicates: true,
    });
    const result = await tx.adminNotification.updateMany({
      where: {
        recipientId: { in: admins.map((admin) => admin.id) },
        dedupeKey: input.dedupeKey,
      },
      data: {
        type: input.type,
        title: input.title,
        body: input.body,
        href: input.href,
        readAt: null,
        createdAt: new Date(),
      },
    });
    if (result.count) {
      await this.enqueueTelegram(tx, input, telegramDedupeKey);
    }
    return result.count;
  }

  async publishDedupeKey(dedupeKey: string) {
    const notifications = await this.prisma.adminNotification.findMany({
      where: { dedupeKey },
    });
    for (const notification of notifications) {
      this.gateway.emitToAdmin(notification.recipientId, notification);
    }
    void this.processTelegramDeliveries();
  }

  private topicFor(input: AdminNotificationInput): TelegramTopicKey | null {
    if (input.type === 'CONSULTATION_REQUEST') return 'CONSULTATIONS';
    if (input.type === 'ORDER_CREATED') return 'ORDERS';
    if (input.type === 'PRODUCT_REVIEW') return 'REVIEWS';
    if (input.type === 'PAYMENT_SUCCESS' || input.type === 'PAYMENT_REVIEW') return 'PAYMENTS';
    if (input.type === 'SHIPMENT_STATUS') return 'SHIPPING';
    if (input.type === 'LOW_STOCK') return 'SYSTEM';
    if (input.type === 'ORDER_ISSUE') {
      const text = `${input.title} ${input.body}`.toLocaleLowerCase();
      if (text.includes('vnpay') || text.includes('thanh toán') || text.includes('thanh toan')) return 'PAYMENTS';
      if (text.includes('ahamove') || text.includes('ghn') || text.includes('vận đơn') || text.includes('van don') || text.includes('vận chuyển') || text.includes('van chuyen')) return 'SHIPPING';
      return 'ORDERS';
    }
    return null;
  }

  private async enqueueTelegram(
    tx: Prisma.TransactionClient,
    input: AdminNotificationInput,
    dedupeKey: string,
  ) {
    const topicKey = this.topicFor(input);
    if (!topicKey) return;
    const settings = await tx.chatTelegramSettings.findUnique({
      where: { id: 'default' },
      select: {
        enabled: true, notifyConsultations: true, notifyOrders: true,
        notifyPayments: true, notifyShipping: true, notifySystem: true, notifyReviews: true,
      },
    });
    const enabledForTopic = topicKey === 'CONSULTATIONS' ? settings?.notifyConsultations
      : topicKey === 'ORDERS' ? settings?.notifyOrders
      : topicKey === 'PAYMENTS' ? settings?.notifyPayments
      : topicKey === 'SHIPPING' ? settings?.notifyShipping
      : topicKey === 'REVIEWS' ? settings?.notifyReviews
      : settings?.notifySystem;
    if (settings?.enabled && enabledForTopic) {
      await tx.adminTelegramDelivery.createMany({
        data: [{ dedupeKey, eventType: input.type, topicKey, title: input.title, body: input.body, href: input.href }],
        skipDuplicates: true,
      });
    }
  }

  async telegramSettings() {
    const [settings, pendingDeliveries, failedDeliveries] = await Promise.all([
      this.prisma.chatTelegramSettings.findUnique({ where: { id: 'default' }, select: {
        enabled: true, notifyConsultations: true, notifyOrders: true, notifyPayments: true,
        notifyShipping: true, notifySystem: true, notifyReviews: true, consultationsThreadId: true, ordersThreadId: true,
        paymentsThreadId: true, shippingThreadId: true, systemThreadId: true, reviewsThreadId: true,
      } }),
      this.prisma.adminTelegramDelivery.count({ where: { status: 'PENDING' } }),
      this.prisma.adminTelegramDelivery.count({ where: { status: 'FAILED' } }),
    ]);
    return {
      enabled: Boolean(settings?.enabled),
      preferences: {
        CONSULTATIONS: settings?.notifyConsultations ?? true,
        ORDERS: settings?.notifyOrders ?? true,
        PAYMENTS: settings?.notifyPayments ?? true,
        SHIPPING: settings?.notifyShipping ?? true,
        SYSTEM: settings?.notifySystem ?? true,
        REVIEWS: settings?.notifyReviews ?? true,
      },
      topics: Object.fromEntries((Object.keys(topicField) as TelegramTopicKey[]).map((key) => [key, {
        title: topicLabel[key], ready: Boolean(settings?.[topicField[key]]),
      }])),
      pendingDeliveries, failedDeliveries,
    };
  }

  async updateTelegramSettings(preferences: Partial<Record<TelegramTopicKey, boolean>>) {
    const data = {
      ...(preferences.CONSULTATIONS !== undefined ? { notifyConsultations: preferences.CONSULTATIONS } : {}),
      ...(preferences.ORDERS !== undefined ? { notifyOrders: preferences.ORDERS } : {}),
      ...(preferences.PAYMENTS !== undefined ? { notifyPayments: preferences.PAYMENTS } : {}),
      ...(preferences.SHIPPING !== undefined ? { notifyShipping: preferences.SHIPPING } : {}),
      ...(preferences.SYSTEM !== undefined ? { notifySystem: preferences.SYSTEM } : {}),
      ...(preferences.REVIEWS !== undefined ? { notifyReviews: preferences.REVIEWS } : {}),
    };
    await this.prisma.chatTelegramSettings.update({ where: { id: 'default' }, data });
    return this.telegramSettings();
  }

  async retryFailedTelegramDeliveries() {
    const result = await this.prisma.adminTelegramDelivery.updateMany({
      where: { status: 'FAILED' },
      data: { status: 'PENDING', attempts: 0, availableAt: new Date(), processedAt: null, lockedAt: null, lastError: null },
    });
    void this.processTelegramDeliveries();
    return { retried: result.count };
  }

  private telegramEncryptionKey() {
    const key = this.config.get('TELEGRAM_CONFIG_ENCRYPTION_KEY', { infer: true });
    if (!key) throw new Error('Thiếu khóa mã hóa Telegram.');
    return Buffer.from(key, 'hex');
  }

  private decryptTelegramSecret(settings: { botTokenCiphertext: string; botTokenIv: string; botTokenAuthTag: string }) {
    const decipher = createDecipheriv('aes-256-gcm', this.telegramEncryptionKey(), Buffer.from(settings.botTokenIv, 'hex'));
    decipher.setAuthTag(Buffer.from(settings.botTokenAuthTag, 'hex'));
    return Buffer.concat([decipher.update(Buffer.from(settings.botTokenCiphertext, 'base64')), decipher.final()]).toString('utf8');
  }

  private async telegramCall<T>(token: string, method: string, payload: Record<string, unknown>): Promise<T> {
    const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload), signal: AbortSignal.timeout(20_000),
    });
    const result = await response.json() as { ok: boolean; result?: T; description?: string; parameters?: { retry_after?: number } };
    if (!response.ok || !result.ok) {
      const error = new Error(result.description ?? `Telegram ${method} failed (${response.status})`);
      Object.assign(error, { retryAfter: result.parameters?.retry_after });
      throw error;
    }
    return result.result as T;
  }

  private async processTelegramDeliveries() {
    if (this.telegramWorkerRunning) return;
    this.telegramWorkerRunning = true;
    try {
      const staleBefore = new Date(Date.now() - 5 * 60_000);
      await this.prisma.adminTelegramDelivery.updateMany({
        where: { status: 'PROCESSING', lockedAt: { lt: staleBefore } },
        data: { status: 'PENDING', lockedAt: null, availableAt: new Date() },
      });
      const jobs = await this.prisma.adminTelegramDelivery.findMany({
        where: { status: 'PENDING', availableAt: { lte: new Date() } }, orderBy: { createdAt: 'asc' }, take: 10,
      });
      for (const job of jobs) {
        const claimed = await this.prisma.adminTelegramDelivery.updateMany({
          where: { id: job.id, status: 'PENDING' }, data: { status: 'PROCESSING', lockedAt: new Date() },
        });
        if (claimed.count === 1) await this.deliverTelegramNotification(job);
      }
    } catch (error) {
      this.logger.error(`Admin Telegram notification worker failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      this.telegramWorkerRunning = false;
    }
  }

  private async deliverTelegramNotification(job: {
    id: string; topicKey: TelegramTopicKey; title: string; body: string; href: string; attempts: number;
  }) {
    try {
      const settings = await this.prisma.chatTelegramSettings.findUnique({ where: { id: 'default' } });
      if (!settings?.enabled) {
        await this.prisma.adminTelegramDelivery.update({ where: { id: job.id }, data: { status: 'SKIPPED', processedAt: new Date(), lockedAt: null, lastError: 'Telegram đã ngắt kết nối.' } });
        return;
      }
      const enabledForTopic = job.topicKey === 'CONSULTATIONS' ? settings.notifyConsultations
        : job.topicKey === 'ORDERS' ? settings.notifyOrders
        : job.topicKey === 'PAYMENTS' ? settings.notifyPayments
        : job.topicKey === 'SHIPPING' ? settings.notifyShipping
        : job.topicKey === 'REVIEWS' ? settings.notifyReviews
        : settings.notifySystem;
      if (!enabledForTopic) {
        await this.prisma.adminTelegramDelivery.update({ where: { id: job.id }, data: { status: 'SKIPPED', processedAt: new Date(), lockedAt: null, lastError: 'Nhóm thông báo đã bị tắt trong cấu hình.' } });
        return;
      }
      const token = this.decryptTelegramSecret(settings);
      const field = topicField[job.topicKey];
      let threadId = settings[field];
      if (threadId === null) {
        const topic = await this.telegramCall<{ message_thread_id: number }>(token, 'createForumTopic', {
          chat_id: settings.groupChatId, name: topicLabel[job.topicKey], icon_color: job.topicKey === 'PAYMENTS' ? 16749490 : 7322096,
        });
        threadId = topic.message_thread_id;
        await this.prisma.chatTelegramSettings.update({ where: { id: 'default' }, data: { [field]: threadId } });
      }
      const frontendUrl = this.config.get('FRONTEND_URL', { infer: true }).replace(/\/$/, '');
      const link = job.href.startsWith('/') ? `${frontendUrl}${job.href}` : job.href;
      await this.telegramCall(token, 'sendMessage', {
        chat_id: settings.groupChatId, message_thread_id: threadId,
        text: `🔔 ${job.title}\n${job.body}`,
        reply_markup: { inline_keyboard: [[{ text: 'Mở trong Admin', url: link }]] },
        disable_web_page_preview: true,
      });
      await this.prisma.adminTelegramDelivery.update({ where: { id: job.id }, data: { status: 'SENT', processedAt: new Date(), lockedAt: null, lastError: null } });
    } catch (error) {
      const attempts = job.attempts + 1;
      const retryAfter = error && typeof error === 'object' && 'retryAfter' in error && typeof error.retryAfter === 'number' ? error.retryAfter : 0;
      const backoff = retryAfter || Math.min(3600, 10 * 2 ** Math.min(attempts, 8));
      await this.prisma.adminTelegramDelivery.update({
        where: { id: job.id }, data: {
          attempts, lastError: (error instanceof Error ? error.message : String(error)).slice(0, 1000),
          status: attempts >= 12 ? 'FAILED' : 'PENDING', availableAt: new Date(Date.now() + backoff * 1000), lockedAt: null,
        },
      });
      this.logger.warn(`Admin Telegram delivery ${job.id} failed (${attempts}): ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async listForAdmin(userId: string) {
    const [items, unreadCount] = await Promise.all([
      this.prisma.adminNotification.findMany({
        where: { recipientId: userId },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
      this.prisma.adminNotification.count({
        where: { recipientId: userId, readAt: null },
      }),
    ]);
    return { items, unreadCount };
  }

  async markRead(userId: string, id: string) {
    const result = await this.prisma.adminNotification.updateMany({
      where: { id, recipientId: userId, readAt: null },
      data: { readAt: new Date() },
    });
    if (!result.count) {
      const existing = await this.prisma.adminNotification.findFirst({
        where: { id, recipientId: userId },
        select: { id: true },
      });
      if (!existing) throw new NotFoundException('Không tìm thấy thông báo.');
    }
    return { success: true };
  }

  async markAllRead(userId: string) {
    const result = await this.prisma.adminNotification.updateMany({
      where: { recipientId: userId, readAt: null },
      data: { readAt: new Date() },
    });
    return { success: true, updated: result.count };
  }
}
