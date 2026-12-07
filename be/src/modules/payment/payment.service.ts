import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Prisma, type Payment, type Order } from 'generated/prisma/client';
import { PrismaService } from 'src/infrastructure/database/prisma.service';
import { VnpayService, type VnpayParams } from './vnpay.service';
import { OrderConfirmationService } from '../order-confirmation/order-confirmation.service';
import { NotificationsService } from '../notifications/notifications.service';
import { releaseCouponUsage } from '../promotions/coupon-usage';

const orderInclude = { payment: true } satisfies Prisma.OrderInclude;

@Injectable()
export class PaymentService {
  private readonly logger = new Logger(PaymentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly vnpay: VnpayService,
    private readonly confirmations: OrderConfirmationService,
    private readonly notifications: NotificationsService,
  ) {}

  async availability() { return { enabled: await this.vnpay.isConfigured() }; }

  async reconcileVnpayOrder(orderId: string, actorId?: string) {
    const payment = await this.prisma.payment.findUnique({
      where: { orderId },
      include: { order: true },
    });
    if (!payment) throw new NotFoundException('Không tìm thấy giao dịch thanh toán cho đơn hàng.');
    if (payment.method !== 'VNPAY') throw new BadRequestException('Đơn hàng này không thanh toán qua VNPay.');

    const result = await this.vnpay.queryTransaction({
      paymentId: payment.id,
      orderCode: payment.order.orderCode,
      amount: Number(payment.amount),
      createdAt: payment.createdAt,
    });
    let response: { reconciled: boolean; paymentStatus: string; transactionStatus: string; transactionNo: string | null; message: string };
    if (result.transactionStatus === '00') {
      await this.applySuccessfulReturn(payment.id, result.transactionNo, actorId, 'ADMIN');
      const updated = await this.prisma.payment.findUnique({ where: { id: payment.id } });
      response = {
        reconciled: updated?.status === 'PAID',
        paymentStatus: updated?.status ?? payment.status,
        transactionStatus: result.transactionStatus,
        transactionNo: result.transactionNo,
        message: updated?.note ?? 'VNPay xác nhận giao dịch thành công; trạng thái thanh toán đã đồng bộ.',
      };
    } else {
      response = {
        reconciled: false,
        paymentStatus: payment.status,
        transactionStatus: result.transactionStatus,
        transactionNo: result.transactionNo,
        message: `VNPay chưa xác nhận giao dịch thành công (mã trạng thái ${result.transactionStatus || 'không rõ'}).`,
      };
    }
    if (actorId && result.transactionStatus !== '00') await this.prisma.auditLog.create({ data: {
      userId: actorId, action: 'PAYMENT_RECONCILIATION_ATTEMPTED', resourceType: 'ORDER', resourceId: payment.orderId,
      before: { orderCode: payment.order.orderCode, paymentStatus: payment.status },
      after: { orderCode: payment.order.orderCode, paymentStatus: response.paymentStatus,
        transactionStatus: response.transactionStatus, reconciled: response.reconciled },
    } });
    return response;
  }

  async verifyReturn(params: VnpayParams) {
    const [validSignature, matchesMerchant] = await Promise.all([
      this.vnpay.verifyCallback(params),
      this.vnpay.matchesMerchant(params),
    ]);
    if (!validSignature || !matchesMerchant) {
      return { valid: false, success: false };
    }
    const payment = await this.prisma.payment.findUnique({
      where: { id: params.vnp_TxnRef }, include: { order: true },
    });
    if (!payment || payment.method !== 'VNPAY' || !this.amountMatches(payment, params.vnp_Amount)) {
      return { valid: false, success: false };
    }
    if (params.vnp_ResponseCode === '00' && params.vnp_TransactionStatus === '00') {
      await this.applySuccessfulReturn(payment.id, params.vnp_TransactionNo || null);
    }
    const current = await this.prisma.payment.findUnique({
      where: { id: payment.id }, include: { order: true },
    });
    if (!current) return { valid: false, success: false };
    const confirmationEmail = await this.prisma.orderConfirmationEmail.findUnique({
      where: { orderId: current.orderId }, select: { status: true, sentAt: true },
    });
    return {
      valid: true,
      success: params.vnp_ResponseCode === '00' && params.vnp_TransactionStatus === '00' && current.status === 'PAID',
      orderId: current.orderId,
      orderCode: current.order.orderCode,
      orderStatus: current.order.status,
      paymentStatus: current.status,
      retryAvailable: (current.order.status === 'PENDING' && current.status === 'PENDING' && Boolean(current.order.expiresAt && current.order.expiresAt > new Date())) ||
        (current.order.status === 'CANCELLED' && current.status === 'FAILED' && current.order.cancelReason === 'SYSTEM_TIMEOUT'),
      confirmationEmailStatus: confirmationEmail?.status ?? null,
      confirmationEmailSentAt: confirmationEmail?.sentAt ?? null,
      note: current.note,
      requiresManualRefund: current.status === 'PAID' && current.order.status === 'CANCELLED',
    };
  }

  private async applySuccessfulReturn(paymentId: string, transactionCode: string | null, actorId?: string, source = 'VNPAY') {
    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT id FROM "orders" WHERE id = (SELECT "order_id" FROM "payments" WHERE id = ${paymentId}) FOR UPDATE`);
      const current = await tx.payment.findUnique({
        where: { id: paymentId },
        include: { order: { include: { items: { include: { inventoryReservations: true } } } } },
      });
      if (!current || current.method !== 'VNPAY' || current.status === 'PAID') return { orderId: null as string | null, notificationKey: null as string | null };

      const now = new Date();
      const alreadyFailed = current.status === 'FAILED';
      const expired = current.order.expiresAt !== null && current.order.expiresAt <= now;
      const late = alreadyFailed || current.order.status !== 'PENDING' || expired;
      await tx.payment.update({ where: { id: paymentId }, data: {
        status: 'PAID', paidAt: now, transactionCode,
        note: late ? 'VNPay xác nhận đã thu tiền; đơn đã hết hạn/hủy hoặc thanh toán lỗi trước đó, cần đối soát hoàn tiền thủ công.' : null,
      } });
      await tx.orderEvent.create({ data: { orderId: current.orderId, type: 'PAYMENT_STATUS_CHANGED', source, actorId: actorId ?? null,
        message: `VNPay xác nhận thanh toán thành công${late ? ', đơn cần đối soát hoàn tiền thủ công.' : '.'}`,
        metadata: { from: current.status, to: 'PAID', transactionCode, late } } });
      if (actorId && source === 'ADMIN') await tx.auditLog.create({ data: {
        userId: actorId, action: 'PAYMENT_RECONCILIATION_ATTEMPTED', resourceType: 'ORDER', resourceId: current.orderId,
        before: { orderCode: current.order.orderCode, paymentStatus: current.status },
        after: { orderCode: current.order.orderCode, paymentStatus: 'PAID', transactionStatus: '00', reconciled: true, requiresManualRefund: late },
      } });
      if (late && current.order.status === 'PENDING') {
        await this.cancelAndRelease(tx, current.order, 'VNPay xác nhận thành công sau khi đơn hết hạn; cần đối soát hoàn tiền thủ công.');
      }
      const notificationKey = late ? `vnpay:late:${current.orderId}` : `vnpay:paid:${current.orderId}`;
      await this.notifications.recordForAdmins(tx, {
        type: late ? 'PAYMENT_REVIEW' : 'PAYMENT_SUCCESS',
        title: late ? 'VNPay cần đối soát thủ công' : 'VNPay thanh toán thành công',
        body: `${current.order.orderCode} · ${Number(current.amount).toLocaleString('vi-VN')}₫${late ? ' · Giao dịch đến sau hạn/đơn đã lỗi, cần xử lý hoàn tiền.' : ''}`,
        href: `/admin/orders/${current.orderId}`,
        dedupeKey: notificationKey,
      });
      if (late) return { orderId: null, notificationKey };
      await this.confirmations.enqueue(tx, current.orderId);
      return { orderId: current.orderId, notificationKey };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    if (result.orderId) this.dispatchConfirmation(result.orderId);
    if (result.notificationKey) void this.notifications.publishDedupeKey(result.notificationKey).catch(() => undefined);
  }

  async handleIpn(params: VnpayParams) {
    try {
      const [validSignature, matchesMerchant] = await Promise.all([
        this.vnpay.verifyCallback(params),
        this.vnpay.matchesMerchant(params),
      ]);
      if (!validSignature || !matchesMerchant) return { RspCode: '97', Message: 'Invalid signature' };
      const payment = await this.prisma.payment.findUnique({ where: { id: params.vnp_TxnRef } });
      if (!payment || payment.method !== 'VNPAY') return { RspCode: '01', Message: 'Order not found' };
      if (!this.amountMatches(payment, params.vnp_Amount)) return { RspCode: '04', Message: 'Invalid amount' };

      const successful = params.vnp_ResponseCode === '00' && params.vnp_TransactionStatus === '00';
      const suspicious = params.vnp_ResponseCode === '07' || params.vnp_TransactionStatus === '07';
      let notificationKey: string | null = null;
      const confirmedOrderId = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw(Prisma.sql`SELECT id FROM "orders" WHERE id = ${payment.orderId} FOR UPDATE`);
        const current = await tx.payment.findUnique({ where: { orderId: payment.orderId }, include: {
          order: { include: { items: { include: { inventoryReservations: true } } } },
        } });
        if (!current) throw new Error('Payment disappeared while processing IPN');
        if (current.status === 'PAID') return null;
        const transactionCode = params.vnp_TransactionNo || null;
        if (current.status === 'FAILED') {
          if (successful) {
            await tx.payment.update({ where: { orderId: payment.orderId }, data: {
              status: 'PAID', paidAt: new Date(), transactionCode,
              note: 'VNPay báo đã thu tiền sau khi đơn hết hạn/hủy; cần đối soát hoàn tiền thủ công.',
            } });
            await tx.orderEvent.create({ data: { orderId: current.orderId, type: 'PAYMENT_STATUS_CHANGED', source: 'VNPAY',
              message: 'VNPay xác nhận đã thu tiền sau khi giao dịch được đánh dấu thất bại; cần đối soát.', metadata: { from: current.status, to: 'PAID', transactionCode, late: true } } });
            const key = `vnpay:late:${current.orderId}`;
            const created = await this.notifications.recordForAdmins(tx, {
              type: 'PAYMENT_REVIEW', title: 'VNPay cần đối soát thủ công',
              body: `${current.order.orderCode} · ${Number(current.amount).toLocaleString('vi-VN')}₫ · Đã thu tiền sau khi đơn bị đánh dấu lỗi.`,
              href: `/admin/orders/${current.orderId}`, dedupeKey: key,
            });
            if (created) notificationKey = key;
          }
          return null;
        }
        if (successful) {
          const late = current.order.status !== 'PENDING' || (current.order.expiresAt && current.order.expiresAt <= new Date());
          await tx.payment.update({ where: { orderId: payment.orderId }, data: {
            status: 'PAID', paidAt: new Date(), transactionCode,
            note: late ? 'VNPay báo đã thu tiền sau khi đơn hết hạn/hủy; cần đối soát hoàn tiền thủ công.' : null,
          } });
          await tx.orderEvent.create({ data: { orderId: current.orderId, type: 'PAYMENT_STATUS_CHANGED', source: 'VNPAY',
            message: `VNPay xác nhận thanh toán${late ? ' muộn; cần đối soát hoàn tiền' : ' thành công'}.`, metadata: { from: current.status, to: 'PAID', transactionCode, late } } });
          if (late && current.order.status === 'PENDING') {
            await this.cancelAndRelease(tx, current.order, 'Thanh toán thành công sau hạn; đơn đã hủy, cần đối soát hoàn tiền thủ công.');
          }
          const key = late ? `vnpay:late:${current.orderId}` : `vnpay:paid:${current.orderId}`;
          const created = await this.notifications.recordForAdmins(tx, {
            type: late ? 'PAYMENT_REVIEW' : 'PAYMENT_SUCCESS',
            title: late ? 'VNPay cần đối soát thủ công' : 'VNPay thanh toán thành công',
            body: `${current.order.orderCode} · ${Number(current.amount).toLocaleString('vi-VN')}₫${late ? ' · Giao dịch đến sau hạn/đơn đã lỗi, cần xử lý hoàn tiền.' : ''}`,
            href: `/admin/orders/${current.orderId}`, dedupeKey: key,
          });
          if (created) notificationKey = key;
          if (!late) {
            await this.confirmations.enqueue(tx, current.orderId);
            return current.orderId;
          }
        } else if (suspicious) {
          await tx.payment.update({ where: { orderId: payment.orderId }, data: {
            transactionCode,
            note: `VNPay trả trạng thái cần kiểm tra (${params.vnp_ResponseCode}/${params.vnp_TransactionStatus}).`,
          } });
          await tx.orderEvent.create({ data: { orderId: current.orderId, type: 'PAYMENT_REVIEW', source: 'VNPAY',
            message: 'VNPay trả trạng thái giao dịch cần kiểm tra thủ công.', metadata: { responseCode: params.vnp_ResponseCode, transactionStatus: params.vnp_TransactionStatus } } });
          const key = `vnpay:review:${current.orderId}`;
          const created = await this.notifications.recordForAdmins(tx, {
            type: 'PAYMENT_REVIEW', title: 'VNPay cần đối soát giao dịch',
            body: `${current.order.orderCode} · Mã phản hồi ${params.vnp_ResponseCode ?? '—'} / trạng thái ${params.vnp_TransactionStatus ?? '—'}.`,
            href: `/admin/orders/${current.orderId}`, dedupeKey: key,
          });
          if (created) notificationKey = key;
        } else {
          await tx.payment.update({ where: { orderId: payment.orderId }, data: {
            status: 'FAILED', transactionCode,
            note: `VNPay từ chối giao dịch (${params.vnp_ResponseCode ?? 'unknown'}).`,
          } });
          await tx.orderEvent.create({ data: { orderId: current.orderId, type: 'PAYMENT_STATUS_CHANGED', source: 'VNPAY',
            message: 'VNPay từ chối giao dịch; trạng thái thanh toán chuyển sang thất bại.', metadata: { from: current.status, to: 'FAILED', responseCode: params.vnp_ResponseCode, transactionStatus: params.vnp_TransactionStatus } } });
          const key = `order:vnpay-failed:${current.orderId}`;
          const created = await this.notifications.recordForAdmins(tx, {
            type: 'ORDER_ISSUE', title: 'Đơn hàng thanh toán VNPay thất bại',
            body: `${current.order.orderCode} · Mã phản hồi ${params.vnp_ResponseCode ?? '—'} / trạng thái ${params.vnp_TransactionStatus ?? '—'}.`,
            href: `/admin/orders/${current.orderId}`, dedupeKey: key,
          });
          if (created) notificationKey = key;
          if (current.order.status === 'PENDING') await this.cancelAndRelease(tx, current.order, 'Thanh toán VNPay thất bại.');
        }
        return null;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      if (confirmedOrderId) this.dispatchConfirmation(confirmedOrderId);
      if (notificationKey) void this.notifications.publishDedupeKey(notificationKey).catch(() => undefined);
      return { RspCode: '00', Message: 'Confirm Success' };
    } catch (error) {
      this.logger.error('VNPay IPN processing failed', error instanceof Error ? error.stack : undefined);
      return { RspCode: '99', Message: 'Unknown error' };
    }
  }

  private dispatchConfirmation(orderId: string) {
    void this.confirmations.dispatchForOrder(orderId).catch((error: unknown) =>
      this.logger.error(`Cannot dispatch order confirmation for ${orderId}`, error instanceof Error ? error.stack : undefined));
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async expireUnpaidOrders() {
    const expired = await this.prisma.order.findMany({ where: {
      status: 'PENDING', expiresAt: { lte: new Date() }, payment: { is: { method: 'VNPAY', status: 'PENDING' } },
    }, select: { id: true }, take: 100 });
    for (const { id } of expired) {
      const notificationKey = `order:vnpay-expired:${id}`;
      const notificationCreated = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw(Prisma.sql`SELECT id FROM "orders" WHERE id = ${id} FOR UPDATE`);
        const order = await tx.order.findUnique({ where: { id }, include: { ...orderInclude, items: { include: { inventoryReservations: true } } } });
        if (!order || order.status !== 'PENDING' || order.payment?.status !== 'PENDING' || !order.expiresAt || order.expiresAt > new Date()) return 0;
        await tx.payment.update({ where: { orderId: id }, data: { status: 'FAILED', note: 'Đơn tự hết hạn do chưa thanh toán VNPay.' } });
        await tx.orderEvent.create({ data: { orderId: id, type: 'PAYMENT_STATUS_CHANGED', source: 'SYSTEM',
          message: 'Đơn hết hạn thanh toán VNPay; giao dịch chuyển sang thất bại.', metadata: { from: order.payment?.status, to: 'FAILED' } } });
        await this.cancelAndRelease(tx, order, 'Hết thời hạn thanh toán VNPay.');
        return this.notifications.recordForAdmins(tx, {
          type: 'ORDER_ISSUE', title: 'Đơn VNPay hết hạn thanh toán',
          body: `${order.orderCode} · Đơn đã tự hủy và hoàn lại lượng hàng đang giữ.`,
          href: `/admin/orders/${id}`, dedupeKey: notificationKey,
        });
      });
      if (notificationCreated) void this.notifications.publishDedupeKey(notificationKey).catch(() => undefined);
    }
  }

  private amountMatches(payment: Payment, amount?: string) {
    return Boolean(amount && /^\d+$/.test(amount) && BigInt(amount) === BigInt(Math.round(Number(payment.amount) * 100)));
  }

  private async cancelAndRelease(tx: Prisma.TransactionClient, order: Pick<Order, 'id' | 'orderCode' | 'status'> & { items: Array<{ inventoryReservations: Array<{ id: string; variantId: string; warehouseId: string; quantity: number; releasedAt: Date | null; consumedAt: Date | null }> }> }, note: string) {
    const now = new Date();
    await releaseCouponUsage(tx, order.id);
    for (const item of order.items) for (const reservation of item.inventoryReservations) {
      if (reservation.releasedAt || reservation.consumedAt) continue;
      const before = await tx.inventory.findUniqueOrThrow({ where: { variantId_warehouseId: { variantId: reservation.variantId, warehouseId: reservation.warehouseId } } });
      const changed = await tx.inventory.updateMany({ where: {
        variantId: reservation.variantId, warehouseId: reservation.warehouseId,
        reservedQuantity: { gte: reservation.quantity },
      }, data: { reservedQuantity: { decrement: reservation.quantity } } });
      if (changed.count !== 1) throw new Error(`Could not release reservation ${reservation.id}`);
      await tx.stockMovement.create({ data: { type: 'RELEASE', quantity: reservation.quantity, referenceType: 'ORDER', referenceId: order.id,
        note: `Nhả giữ kho do đơn ${order.orderCode} bị hủy: ${note}`, variantId: reservation.variantId, warehouseId: reservation.warehouseId,
        quantityBefore: before.quantity, quantityAfter: before.quantity, reservedBefore: before.reservedQuantity,
        reservedAfter: before.reservedQuantity - reservation.quantity } });
      await tx.orderInventoryReservation.update({ where: { id: reservation.id }, data: { releasedAt: now } });
    }
    await tx.order.update({ where: { id: order.id }, data: {
      status: 'CANCELLED', cancelledAt: now, cancelReason: 'SYSTEM_TIMEOUT', cancelNote: note,
    } });
    await tx.orderEvent.create({ data: { orderId: order.id, type: 'ORDER_STATUS_CHANGED', source: 'SYSTEM',
      message: `Đơn ${order.orderCode} được hệ thống hủy: ${note}`, metadata: { from: order.status, to: 'CANCELLED', reason: note } } });
  }
}
