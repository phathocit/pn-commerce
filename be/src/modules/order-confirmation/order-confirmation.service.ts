import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Prisma } from 'generated/prisma/client';
import { PrismaService } from 'src/infrastructure/database/prisma.service';
import { MailService } from '../mail/mail.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ProductReviewService } from '../product-review/product-review.service';

@Injectable()
export class OrderConfirmationService {
  private readonly logger = new Logger(OrderConfirmationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly notifications: NotificationsService,
    private readonly reviews: ProductReviewService,
  ) {}

  enqueue(tx: Prisma.TransactionClient, orderId: string) {
    return tx.orderConfirmationEmail.create({ data: { orderId } });
  }

  async enqueueCancellation(tx: Prisma.TransactionClient, orderId: string, recipient: string) {
    await tx.outboxEvent.create({ data: {
      eventType: 'ORDER_CANCELLED_EMAIL', aggregateType: 'ORDER', aggregateId: orderId, payload: { orderId },
    } });
    await tx.emailDelivery.create({ data: {
      eventKey: `order-cancelled:${orderId}`, orderId, recipient, template: 'ORDER_CANCELLED',
    } });
  }

  enqueueGuestProductReviewEmail(tx: Prisma.TransactionClient, orderId: string, recipient: string) {
    return Promise.all([
      tx.outboxEvent.create({ data: {
        eventType: 'GUEST_PRODUCT_REVIEW_EMAIL', aggregateType: 'ORDER', aggregateId: orderId, payload: { orderId },
      } }),
      tx.emailDelivery.create({ data: {
        eventKey: `guest-product-review:${orderId}`, orderId, recipient, template: 'GUEST_PRODUCT_REVIEW',
      } }),
    ]);
  }

  async dispatchGuestProductReviewEmail(orderId: string): Promise<void> {
    const now = new Date();
    const event = await this.prisma.outboxEvent.findFirst({
      where: { eventType: 'GUEST_PRODUCT_REVIEW_EMAIL', aggregateType: 'ORDER', aggregateId: orderId,
        status: { in: ['PENDING', 'QUEUED'] }, availableAt: { lte: now } },
      orderBy: { createdAt: 'asc' },
    });
    if (!event) return;
    const lockedUntil = new Date(now.getTime() + 5 * 60_000);
    const claimed = await this.prisma.outboxEvent.updateMany({
      where: { id: event.id, status: { in: ['PENDING', 'QUEUED'] }, availableAt: { lte: now } },
      data: { status: 'QUEUED', availableAt: lockedUntil, attempts: { increment: 1 } },
    });
    if (claimed.count !== 1) return;
    const attempt = event.attempts + 1;
    const eventKey = `guest-product-review:${orderId}`;
    await this.prisma.emailDelivery.updateMany({ where: { eventKey }, data: { attempts: { increment: 1 } } });
    try {
      const order = await this.prisma.order.findUnique({ where: { id: orderId }, include: {
        items: { orderBy: { createdAt: 'asc' }, include: { variant: { include: { product: { select: { id: true, name: true, slug: true } } } } } },
      } });
      if (!order || order.status !== 'COMPLETED' || order.userId) throw new Error('Đơn không đủ điều kiện gửi email mời đánh giá.');
      const siteUrl = process.env.PUBLIC_SITE_URL || process.env.FRONTEND_URL;
      if (!siteUrl) throw new Error('Thiếu URL website để tạo liên kết đánh giá.');
      const seen = new Set<string>();
      const items = order.items.flatMap((item) => {
        const product = item.variant.product;
        if (seen.has(product.id)) return [];
        seen.add(product.id);
        const token = this.reviews.createGuestReviewToken(order.id, item.id, product.id);
        return [{ name: product.name, url: new URL(`/${encodeURIComponent(product.slug)}/#danh-gia?reviewToken=${encodeURIComponent(token)}`, siteUrl).toString() }];
      });
      if (!items.length) throw new Error('Đơn hàng không có sản phẩm để đánh giá.');
      await this.mail.sendGuestProductReviewInvitation({ email: order.receiverEmail, name: order.receiverName, orderCode: order.orderCode, items });
      await this.prisma.$transaction([
        this.prisma.outboxEvent.update({ where: { id: event.id }, data: { status: 'PROCESSED', processedAt: new Date(), lastError: null } }),
        this.prisma.emailDelivery.updateMany({ where: { eventKey }, data: { status: 'SENT', sentAt: new Date(), lastError: null } }),
        this.prisma.orderEvent.create({ data: { orderId, type: 'EMAIL_SENT', source: 'SYSTEM', message: 'Email mời đánh giá sản phẩm đã được gửi cho khách vãng lai.', metadata: { template: 'GUEST_PRODUCT_REVIEW', attempt, productCount: items.length } } }),
      ]);
    } catch (error) {
      const smtpError = error as { responseCode?: unknown };
      const responseCode = typeof smtpError?.responseCode === 'number' ? smtpError.responseCode : null;
      const terminal = (responseCode !== null && responseCode >= 500 && responseCode < 600) || attempt >= 6;
      const retryDelayMinutes = [1, 5, 15, 60, 360][Math.max(0, attempt - 1)] ?? 360;
      const lastError = error instanceof Error ? error.message.slice(0, 500) : 'Không gửi được email mời đánh giá.';
      await this.prisma.$transaction([
        this.prisma.outboxEvent.update({ where: { id: event.id }, data: { status: terminal ? 'FAILED' : 'PENDING', availableAt: terminal ? lockedUntil : new Date(Date.now() + retryDelayMinutes * 60_000), lastError } }),
        this.prisma.emailDelivery.updateMany({ where: { eventKey }, data: { status: terminal ? 'FAILED' : 'PENDING', lastError } }),
        ...(attempt === 1 || terminal ? [this.prisma.orderEvent.create({ data: { orderId, type: 'EMAIL_FAILED', source: 'SYSTEM', message: terminal ? 'Không gửi được email mời đánh giá; đã dừng tự động thử lại.' : 'Chưa gửi được email mời đánh giá; hệ thống sẽ tự thử lại.', metadata: { template: 'GUEST_PRODUCT_REVIEW', attempt, terminal, responseCode, error: lastError } } })] : []),
      ]);
      this.logger.error(`Guest product review invitation ${terminal ? 'failed permanently' : 'retry scheduled'} for order ${orderId}`);
    }
  }

  async dispatchCancellationEmail(orderId: string): Promise<void> {
    const now = new Date();
    const event = await this.prisma.outboxEvent.findFirst({
      where: { eventType: 'ORDER_CANCELLED_EMAIL', aggregateType: 'ORDER', aggregateId: orderId,
        status: { in: ['PENDING', 'QUEUED'] }, availableAt: { lte: now } },
      orderBy: { createdAt: 'asc' },
    });
    if (!event) return;
    const lockedUntil = new Date(now.getTime() + 5 * 60_000);
    const claimed = await this.prisma.outboxEvent.updateMany({
      where: { id: event.id, status: { in: ['PENDING', 'QUEUED'] }, availableAt: { lte: now } },
      data: { status: 'QUEUED', availableAt: lockedUntil, attempts: { increment: 1 } },
    });
    if (claimed.count !== 1) return;
    const attempt = event.attempts + 1;
    const eventKey = `order-cancelled:${orderId}`;
    await this.prisma.emailDelivery.updateMany({ where: { eventKey }, data: { attempts: { increment: 1 } } });
    try {
      const order = await this.prisma.order.findUnique({ where: { id: orderId } });
      if (!order || order.status !== 'CANCELLED') throw new Error('Đơn hàng chưa ở trạng thái đã hủy.');
      const siteUrl = process.env.PUBLIC_SITE_URL || process.env.FRONTEND_URL;
      if (!siteUrl) throw new Error('Thiếu URL website để tạo liên kết đơn hàng.');
      await this.mail.sendOrderCancellation({
        orderCode: order.orderCode,
        receiverName: order.receiverName,
        receiverEmail: order.receiverEmail,
        cancelledAt: order.cancelledAt ?? new Date(),
        cancelNote: order.cancelNote,
        orderUrl: order.userId
          ? new URL('/tai-khoan/?tab=orders', siteUrl).toString()
          : new URL(`/tra-cuu-don/?orderCode=${encodeURIComponent(order.orderCode)}`, siteUrl).toString(),
      });
      await this.prisma.$transaction([
        this.prisma.outboxEvent.update({ where: { id: event.id }, data: { status: 'PROCESSED', processedAt: new Date(), lastError: null } }),
        this.prisma.emailDelivery.updateMany({ where: { eventKey }, data: { status: 'SENT', sentAt: new Date(), lastError: null } }),
        this.prisma.orderEvent.create({ data: { orderId, type: 'EMAIL_SENT', source: 'SYSTEM',
          message: 'Email thông báo hủy đơn đã được gửi cho khách.', metadata: { template: 'ORDER_CANCELLED', attempt } } }),
      ]);
      this.logger.log(`Order cancellation email sent for ${order.orderCode}`);
    } catch (error) {
      const smtpError = error as { responseCode?: unknown };
      const responseCode = typeof smtpError?.responseCode === 'number' ? smtpError.responseCode : null;
      const terminal = (responseCode !== null && responseCode >= 500 && responseCode < 600) || attempt >= 6;
      const retryDelayMinutes = [1, 5, 15, 60, 360][Math.max(0, attempt - 1)] ?? 360;
      const lastError = error instanceof Error ? error.message.slice(0, 500) : 'Không gửi được email thông báo hủy đơn.';
      await this.prisma.$transaction([
        this.prisma.outboxEvent.update({ where: { id: event.id }, data: {
          status: terminal ? 'FAILED' : 'PENDING', availableAt: terminal ? lockedUntil : new Date(Date.now() + retryDelayMinutes * 60_000), lastError,
        } }),
        this.prisma.emailDelivery.updateMany({ where: { eventKey }, data: { status: terminal ? 'FAILED' : 'PENDING', lastError } }),
        ...(attempt === 1 || terminal ? [this.prisma.orderEvent.create({ data: { orderId, type: 'EMAIL_FAILED', source: 'SYSTEM',
          message: terminal ? 'Không gửi được email thông báo hủy đơn; đã dừng tự động thử lại.' : 'Chưa gửi được email thông báo hủy đơn; hệ thống sẽ tự thử lại.',
          metadata: { template: 'ORDER_CANCELLED', attempt, terminal, responseCode, error: lastError } } })] : []),
      ]);
      if (attempt === 1 || terminal) {
        const notificationKey = `order:cancellation-email-failed:${orderId}:${terminal ? 'terminal' : 'retrying'}`;
        try {
          const created = await this.prisma.$transaction((tx) => this.notifications.recordForAdmins(tx, {
            type: 'ORDER_ISSUE',
            title: terminal ? 'Email thông báo hủy đơn không gửi được' : 'Email thông báo hủy đơn đang được thử lại',
            body: `Đơn ${orderId} · Lần thử ${attempt}/6 ${terminal ? 'đã dừng' : 'thất bại, hệ thống sẽ tự thử lại'}.`,
            href: `/admin/orders/${orderId}`,
            dedupeKey: notificationKey,
          }));
          if (created) void this.notifications.publishDedupeKey(notificationKey).catch(() => undefined);
        } catch (notificationError) {
          this.logger.warn('Could not create admin notification for cancellation email failure');
        }
      }
      this.logger.error(`Order cancellation email ${terminal ? 'failed permanently' : 'retry scheduled'} for ${orderId}`);
    }
  }

  async dispatchForOrder(orderId: string): Promise<void> {
    const now = new Date();
    const lockedUntil = new Date(now.getTime() + 5 * 60_000);
    const claimed = await this.prisma.orderConfirmationEmail.updateMany({
      where: {
        orderId,
        status: { in: ['PENDING', 'SENDING'] },
        nextAttemptAt: { lte: now },
        OR: [{ lockedUntil: null }, { lockedUntil: { lte: now } }],
      },
      data: { status: 'SENDING', lockedUntil, attempts: { increment: 1 } },
    });
    if (claimed.count !== 1) return;

    const notification = await this.prisma.orderConfirmationEmail.findUniqueOrThrow({ where: { orderId } });
    try {
      const order = await this.prisma.order.findUnique({
        where: { id: orderId },
        include: { payment: true, items: { orderBy: { createdAt: 'asc' } } },
      });
      if (!order || order.status === 'CANCELLED') {
        await this.prisma.orderConfirmationEmail.updateMany({
          where: { orderId, status: 'SENDING', lockedUntil },
          data: { status: 'SKIPPED', lockedUntil: null },
        });
        if (order) await this.logEvent(orderId, 'EMAIL_SKIPPED', 'Email xác nhận không gửi vì đơn đã bị hủy.');
        return;
      }
      const paymentMethod = order.payment?.method;
      if ((paymentMethod !== 'COD' && paymentMethod !== 'VNPAY') ||
        (paymentMethod === 'VNPAY' && order.payment?.status !== 'PAID')) {
        throw new Error('Đơn hàng chưa đủ điều kiện gửi xác nhận.');
      }
      const siteUrl = process.env.PUBLIC_SITE_URL || process.env.FRONTEND_URL;
      if (!siteUrl) throw new Error('Thiếu URL website để tạo liên kết đơn hàng.');
      await this.mail.sendOrderConfirmation({
        orderId: order.id,
        orderCode: order.orderCode,
        receiverName: order.receiverName,
        receiverEmail: order.receiverEmail,
        receiverPhone: order.receiverPhone,
        shippingAddress: order.shippingAddress,
        createdAt: order.createdAt,
        paymentMethod,
        items: order.items.map((item) => {
          const snapshot = item.productSnapshot as { productName?: string } | null;
          return {
            name: snapshot?.productName || 'Sản phẩm',
            quantity: item.quantity,
            unitPrice: Number(item.unitPrice),
            subtotal: Number(item.subtotal),
          };
        }),
        subtotal: Number(order.subtotal),
        vatAmount: Number(order.vatAmount),
        shippingFee: Number(order.shippingFee),
        totalAmount: Number(order.totalAmount),
        shippingFeePending: order.requiresShippingConfirmation,
        invoiceRequested: order.invoiceRequested,
        orderUrl: order.userId
          ? new URL('/tai-khoan/?tab=orders', siteUrl).toString()
          : new URL(`/tra-cuu-don/?orderCode=${encodeURIComponent(order.orderCode)}`, siteUrl).toString(),
      });
      await this.prisma.orderConfirmationEmail.updateMany({
        where: { orderId, status: 'SENDING', lockedUntil },
        data: { status: 'SENT', sentAt: new Date(), lockedUntil: null, lastError: null },
      });
      await this.logEvent(orderId, 'EMAIL_SENT', 'Email xác nhận đơn hàng đã được gửi.', { attempt: notification.attempts });
      this.logger.log(`Order confirmation sent for ${order.orderCode}`);
    } catch (error) {
      const smtpError = error as { responseCode?: unknown; code?: unknown };
      const responseCode = typeof smtpError?.responseCode === 'number' ? smtpError.responseCode : null;
      const permanentRejection = responseCode !== null && responseCode >= 500 && responseCode < 600;
      const maxAttempts = 6;
      const terminal = permanentRejection || notification.attempts >= maxAttempts;
      const retryDelayMinutes = [1, 5, 15, 60, 360][Math.max(0, notification.attempts - 1)] ?? 360;
      await this.prisma.orderConfirmationEmail.updateMany({
        where: { orderId, status: 'SENDING', lockedUntil },
        data: {
          status: terminal ? 'FAILED' : 'PENDING',
          lockedUntil: null,
          ...(terminal ? {} : { nextAttemptAt: new Date(Date.now() + retryDelayMinutes * 60_000) }),
          lastError: error instanceof Error ? error.message.slice(0, 500) : 'Không gửi được email.',
        },
      });
      if (notification.attempts === 1 || terminal) {
        await this.logEvent(orderId, 'EMAIL_FAILED', terminal
          ? 'Không gửi được email xác nhận; đã dừng tự động thử lại. Kiểm tra địa chỉ email người nhận hoặc cấu hình SMTP.'
          : 'Chưa gửi được email xác nhận; hệ thống sẽ tự thử lại.',
        { attempt: notification.attempts, terminal, responseCode });
      }
      const notificationKey = `order:confirmation-email-failed:${orderId}:${terminal ? 'terminal' : 'retrying'}`;
      try {
        const created = await this.prisma.$transaction((tx) => this.notifications.recordForAdmins(tx, {
          type: 'ORDER_ISSUE',
          title: terminal ? 'Email xác nhận đơn không gửi được' : 'Email xác nhận đơn đang được thử lại',
          body: terminal
            ? `Đơn ${orderId} · Đã dừng gửi tự động sau ${notification.attempts} lần thử. Kiểm tra email người nhận hoặc cấu hình SMTP.`
            : `Đơn ${orderId} · Lần thử ${notification.attempts}/${maxAttempts} thất bại; hệ thống sẽ tự thử lại.`,
          href: `/admin/orders/${orderId}`,
          dedupeKey: notificationKey,
        }));
        if (created) void this.notifications.publishDedupeKey(notificationKey).catch(() => undefined);
      } catch (notificationError) {
        this.logger.warn('Could not create admin notification for failed confirmation email');
      }
      this.logger.error(`Order confirmation ${terminal ? 'permanently failed' : 'retry scheduled'} for order ${orderId} (attempt ${notification.attempts}/${maxAttempts})`);
    }
  }

  private async logEvent(orderId: string, type: string, message: string, metadata?: Record<string, unknown>) {
    try { await this.prisma.orderEvent.create({ data: { orderId, type, source: 'SYSTEM', message, metadata: metadata as Prisma.InputJsonValue | undefined } }); }
    catch (error) { this.logger.warn(`Could not record ${type} for order ${orderId}: ${error instanceof Error ? error.message : 'unknown error'}`); }
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async retryPending(): Promise<void> {
    const pending = await this.prisma.orderConfirmationEmail.findMany({
      where: {
        status: { in: ['PENDING', 'SENDING'] },
        nextAttemptAt: { lte: new Date() },
        OR: [{ lockedUntil: null }, { lockedUntil: { lte: new Date() } }],
      },
      select: { orderId: true },
      orderBy: { createdAt: 'asc' },
      take: 30,
    });
    await Promise.all(pending.map(({ orderId }) => this.dispatchForOrder(orderId)));
    const cancellationEmails = await this.prisma.outboxEvent.findMany({
      where: { eventType: 'ORDER_CANCELLED_EMAIL', status: { in: ['PENDING', 'QUEUED'] }, availableAt: { lte: new Date() } },
      select: { aggregateId: true }, orderBy: { createdAt: 'asc' }, take: 30,
    });
    await Promise.all(cancellationEmails.map(({ aggregateId }) => this.dispatchCancellationEmail(aggregateId)));
    const reviewEmails = await this.prisma.outboxEvent.findMany({
      where: { eventType: 'GUEST_PRODUCT_REVIEW_EMAIL', status: { in: ['PENDING', 'QUEUED'] }, availableAt: { lte: new Date() } },
      select: { aggregateId: true }, orderBy: { createdAt: 'asc' }, take: 30,
    });
    await Promise.all(reviewEmails.map(({ aggregateId }) => this.dispatchGuestProductReviewEmail(aggregateId)));
  }
}
