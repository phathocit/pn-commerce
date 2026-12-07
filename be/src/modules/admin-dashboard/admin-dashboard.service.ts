import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from 'generated/prisma/client';
import { PrismaService } from 'src/infrastructure/database/prisma.service';

const DAY = 24 * 60 * 60 * 1000;

@Injectable()
export class AdminDashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async summary(from?: string, to?: string) {
    const end = to ? this.parseDate(to, 'to') : new Date();
    end.setUTCHours(23, 59, 59, 999);
    const start = from ? this.parseDate(from, 'from') : new Date(end.getTime() - 6 * DAY);
    start.setUTCHours(0, 0, 0, 0);
    if (start > end) throw new BadRequestException('Ngày bắt đầu phải trước ngày kết thúc.');
    if (end.getTime() - start.getTime() > 90 * DAY) throw new BadRequestException('Khoảng thời gian tối đa là 90 ngày.');

    const periodLength = Math.max(DAY, end.getTime() - start.getTime() + 1);
    const previousEnd = new Date(start.getTime() - 1);
    const previousStart = new Date(previousEnd.getTime() - periodLength + 1);
    const currentRange = { gte: start, lte: end };
    const previousRange = { gte: previousStart, lte: previousEnd };
    const now = new Date();
    const stalePendingCutoff = new Date(now.getTime() - 15 * 60 * 1000);
    const stalePaymentCutoff = new Date(now.getTime() - 30 * 60 * 1000);
    const staleShipmentCutoff = new Date(now.getTime() - 48 * 60 * 60 * 1000);
    const attentionWhere: Prisma.OrderWhereInput = {
      status: { not: 'CANCELLED' as const },
      OR: [
        { status: 'PENDING' as const, createdAt: { lte: stalePendingCutoff } },
        { payment: { is: { status: 'FAILED' as const } } },
        { payment: { is: { method: 'VNPAY' as const, status: 'PENDING' as const, createdAt: { lte: stalePaymentCutoff } } } },
        { status: 'SHIPPING' as const, shipment: { is: { OR: [
          { lastSyncedAt: { lte: staleShipmentCutoff } },
          { lastSyncedAt: null, createdAt: { lte: staleShipmentCutoff } },
        ] } } },
      ],
    };

    const [settings, pendingOrders, paymentChecks, shipmentIssues, openConversations, emailFailures, consultationRequestsNew, lowRatingReviews, trackedVariants,
      recentOrders, recentConsultations, orderCount, eligibleOrderCount, paidNewOrderCount, previousOrderCount, paidPayments, previousPaidPayments, statuses, methods,
      topProductRows, needsAttentionOrders, needsAttentionCount, dailyOrderRows] = await Promise.all([
      this.prisma.integrationSettings.findUnique({ where: { id: 'default' }, select: { lowStockThreshold: true } }),
      this.prisma.order.count({ where: { status: 'PENDING' } }),
      this.prisma.payment.count({ where: { method: 'VNPAY', status: 'PENDING', order: { is: { status: { not: 'CANCELLED' } } } } }),
      this.prisma.orderShipment.count({ where: { OR: [{ status: 'ERROR' }, { lastError: { not: null } }] } }),
      this.prisma.chatConversation.count({ where: { status: 'OPEN' } }),
      this.prisma.orderConfirmationEmail.count({ where: { status: 'FAILED' } }),
      this.prisma.consultationRequest.count({ where: { status: 'NEW' } }),
      this.prisma.productReview.count({ where: { rating: { lte: 3 } } }),
      this.prisma.productVariant.findMany({
        where: { status: 'ACTIVE', deletedAt: null, inventoryMode: 'TRACKED', product: { status: 'PUBLISHED', deletedAt: null } },
        select: { id: true, sku: true, product: { select: { name: true } }, inventories: { select: { quantity: true, reservedQuantity: true } } },
      }),
      this.prisma.order.findMany({ orderBy: { createdAt: 'desc' }, take: 8, select: {
        id: true, orderCode: true, receiverName: true, totalAmount: true, status: true, createdAt: true,
        payment: { select: { method: true, status: true } }, shipment: { select: { provider: true, status: true } },
      } }),
      this.prisma.consultationRequest.findMany({ orderBy: { createdAt: 'desc' }, take: 5, select: { id: true, name: true, serviceName: true, status: true, emailStatus: true, createdAt: true } }),
      this.prisma.order.count({ where: { createdAt: currentRange } }),
      this.prisma.order.count({ where: { createdAt: currentRange, status: { not: 'CANCELLED' } } }),
      this.prisma.order.count({ where: { createdAt: currentRange, status: { not: 'CANCELLED' }, payment: { is: { status: 'PAID' } } } }),
      this.prisma.order.count({ where: { createdAt: previousRange } }),
      this.prisma.payment.findMany({ where: { status: 'PAID', paidAt: currentRange, order: { is: { status: { not: 'CANCELLED' } } } }, select: { amount: true, paidAt: true, method: true } }),
      this.prisma.payment.findMany({ where: { status: 'PAID', paidAt: previousRange, order: { is: { status: { not: 'CANCELLED' } } } }, select: { amount: true, paidAt: true, method: true } }),
      this.prisma.order.groupBy({ by: ['status'], where: { createdAt: currentRange }, _count: { _all: true } }),
      this.prisma.payment.groupBy({ by: ['method'], where: { createdAt: currentRange }, _count: { _all: true } }),
      this.prisma.$queryRaw<Array<{ productId: string; productName: string; slug: string; quantity: number; revenue: number }>>(Prisma.sql`
        SELECT oi.product_snapshot->>'productId' AS "productId",
          MAX(oi.product_snapshot->>'productName') AS "productName",
          MAX(oi.product_snapshot->>'productSlug') AS "slug",
          SUM(oi.quantity)::int AS "quantity",
          SUM(oi.subtotal)::float8 AS "revenue"
        FROM order_items oi
        JOIN orders o ON o.id = oi.order_id
        JOIN payments p ON p.order_id = o.id
        WHERE p.status = 'PAID' AND p.paid_at >= ${start} AND p.paid_at <= ${end}
          AND o.status <> 'CANCELLED' AND oi.product_snapshot->>'productId' IS NOT NULL
        GROUP BY oi.product_snapshot->>'productId'
        ORDER BY "quantity" DESC, "revenue" DESC
        LIMIT 5`),
      this.prisma.order.findMany({ where: attentionWhere, orderBy: { createdAt: 'asc' }, take: 8, select: {
        id: true, orderCode: true, receiverName: true, status: true, createdAt: true,
        payment: { select: { method: true, status: true, createdAt: true } },
        shipment: { select: { provider: true, status: true, lastSyncedAt: true, createdAt: true } },
      } }),
      this.prisma.order.count({ where: attentionWhere }),
      this.prisma.$queryRaw<Array<{ date: string; count: number }>>(Prisma.sql`
        SELECT TO_CHAR(DATE_TRUNC('day', created_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS date,
          COUNT(*)::int AS count
        FROM orders
        WHERE created_at >= ${start} AND created_at <= ${end}
        GROUP BY 1
        ORDER BY 1`),
    ]);

    const lowStockThreshold = settings?.lowStockThreshold ?? 5;
    const lowStock = trackedVariants.flatMap((variant) => {
      const available = variant.inventories.reduce((sum, inventory) => sum + inventory.quantity - inventory.reservedQuantity, 0);
      return available <= lowStockThreshold ? [{ variantId: variant.id, productName: variant.product.name, sku: variant.sku, available }] : [];
    }).sort((a, b) => a.available - b.available).slice(0, 8);
    const paidRevenue = paidPayments.reduce((sum, payment) => sum + Number(payment.amount), 0);
    const previousRevenue = previousPaidPayments.reduce((sum, payment) => sum + Number(payment.amount), 0);
    const paidOrderCount = paidPayments.length;
    const salesByDay = new Map<string, number>();
    for (const payment of paidPayments) {
      if (!payment.paidAt) continue;
      const key = payment.paidAt.toISOString().slice(0, 10);
      salesByDay.set(key, (salesByDay.get(key) ?? 0) + Number(payment.amount));
    }
    const dailyRevenue: Array<{ date: string; revenue: number }> = [];
    const ordersByDay = new Map(dailyOrderRows.map((row) => [row.date, Number(row.count)]));
    const dailyOrders: Array<{ date: string; count: number }> = [];
    for (let cursor = new Date(start); cursor <= end; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
      const key = cursor.toISOString().slice(0, 10);
      dailyRevenue.push({ date: key, revenue: salesByDay.get(key) ?? 0 });
      dailyOrders.push({ date: key, count: ordersByDay.get(key) ?? 0 });
    }
    const paymentMethodCounts = Object.fromEntries(methods.map((entry) => [entry.method, entry._count._all]));
    const orderStatusCounts = Object.fromEntries(statuses.map((entry) => [entry.status, entry._count._all]));
    const needsAttention = needsAttentionOrders.map((order) => {
      if (order.payment?.status === 'FAILED') return { ...order, issue: 'PAYMENT_FAILED', issueAt: order.payment.createdAt };
      if (order.payment?.method === 'VNPAY' && order.payment.status === 'PENDING' && order.payment.createdAt <= stalePaymentCutoff)
        return { ...order, issue: 'PAYMENT_PENDING', issueAt: order.payment.createdAt };
      if (order.status === 'SHIPPING' && order.shipment && (order.shipment.lastSyncedAt ?? order.shipment.createdAt) <= staleShipmentCutoff)
        return { ...order, issue: 'SHIPMENT_STALE', issueAt: order.shipment.lastSyncedAt ?? order.shipment.createdAt };
      return { ...order, issue: 'ORDER_PENDING', issueAt: order.createdAt };
    });

    return {
      range: { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) },
      metrics: {
        paidRevenue, previousRevenue, paidOrderCount,
        averageOrderValue: paidOrderCount ? paidRevenue / paidOrderCount : 0,
        orderCount, previousOrderCount,
        paidOrderRate: eligibleOrderCount ? (paidNewOrderCount / eligibleOrderCount) * 100 : 0,
        pendingOrders, paymentChecks, shipmentIssues, emailFailures,
        consultationRequestsNew,
        lowRatingReviews,
        lowStockCount: trackedVariants.reduce((count, variant) => {
          const available = variant.inventories.reduce((sum, inventory) => sum + inventory.quantity - inventory.reservedQuantity, 0);
          return count + (available <= lowStockThreshold ? 1 : 0);
        }, 0),
        lowStockThreshold,
        openConversations,
      },
      dailyRevenue,
      dailyOrders,
      orderStatusCounts,
      paymentMethodCounts,
      lowStock,
      recentOrders,
      recentConsultations,
      topProducts: topProductRows.map((product) => ({ ...product, revenue: Number(product.revenue) })),
      needsAttentionOrders: needsAttention,
      needsAttentionCount,
      generatedAt: new Date().toISOString(),
    };
  }

  private parseDate(value: string, field: string) {
    const date = new Date(`${value}T00:00:00.000Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
      throw new BadRequestException(`Ngày ${field} không hợp lệ.`);
    }
    return date;
  }
}
