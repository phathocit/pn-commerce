import { BadRequestException } from '@nestjs/common';
import { AdminDashboardService } from './admin-dashboard.service';

describe('AdminDashboardService', () => {
  const makeService = () => {
    const prisma = {
      integrationSettings: { findUnique: jest.fn().mockResolvedValue({ lowStockThreshold: 5 }) },
      order: {
        count: jest.fn().mockResolvedValue(2),
        findMany: jest.fn().mockResolvedValue([{ id: 'order-1' }]),
        groupBy: jest.fn().mockResolvedValue([{ status: 'PENDING', _count: { _all: 2 } }]),
      },
      payment: {
        count: jest.fn().mockResolvedValue(1),
        findMany: jest.fn().mockResolvedValue([{ amount: 1200, paidAt: new Date('2026-10-07T10:00:00.000Z'), method: 'VNPAY' }]),
        groupBy: jest.fn().mockResolvedValue([{ method: 'VNPAY', _count: { _all: 1 } }]),
      },
      orderShipment: { count: jest.fn().mockResolvedValue(3) },
      orderConfirmationEmail: { count: jest.fn().mockResolvedValue(1) },
      consultationRequest: { count: jest.fn().mockResolvedValue(2), findMany: jest.fn().mockResolvedValue([{ id: 'lead-1' }]) },
      productReview: { count: jest.fn().mockResolvedValue(3) },
      chatConversation: { count: jest.fn().mockResolvedValue(4) },
      productVariant: { findMany: jest.fn().mockResolvedValue([
        { id: 'variant-low', sku: 'LOW-1', product: { name: 'Sản phẩm sắp hết' }, inventories: [{ quantity: 8, reservedQuantity: 4 }] },
        { id: 'variant-ok', sku: 'OK-1', product: { name: 'Sản phẩm đủ hàng' }, inventories: [{ quantity: 10, reservedQuantity: 2 }] },
      ]) },
      $queryRaw: jest.fn().mockResolvedValue([{ date: '2026-10-07', count: 2 }]),
    };
    return { prisma, service: new AdminDashboardService(prisma as never) };
  };

  it('returns sales and operational data for the selected period', async () => {
    const { prisma, service } = makeService();
    const result = await service.summary('2026-10-07', '2026-10-07');

    expect(result.metrics).toMatchObject({ paidRevenue: 1200, paidOrderCount: 1, averageOrderValue: 1200, orderCount: 2,
      pendingOrders: 2, paymentChecks: 1, shipmentIssues: 3, lowStockCount: 1, openConversations: 4, emailFailures: 1, consultationRequestsNew: 2, lowRatingReviews: 3 });
    expect(result.dailyRevenue).toEqual([{ date: '2026-10-07', revenue: 1200 }]);
    expect(result.dailyOrders).toEqual([{ date: '2026-10-07', count: 2 }]);
    expect(result.lowStock).toEqual([{ variantId: 'variant-low', productName: 'Sản phẩm sắp hết', sku: 'LOW-1', available: 4 }]);
    expect(result.recentOrders).toEqual([{ id: 'order-1' }]);
    expect(result.recentConsultations).toEqual([{ id: 'lead-1' }]);
    expect(prisma.order.findMany).toHaveBeenCalledWith(expect.objectContaining({ take: 8, orderBy: { createdAt: 'desc' } }));
    expect(prisma.payment.findMany).toHaveBeenCalledTimes(2);
  });

  it('rejects invalid and excessively wide date ranges', async () => {
    const { service } = makeService();
    await expect(service.summary('2026-02-30', '2026-03-01')).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.summary('2026-01-01', '2026-10-01')).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.summary('2026-10-08', '2026-10-07')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('flags pending orders after 15 minutes', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-10-22T12:00:00.000Z'));
    try {
      const { prisma, service } = makeService();
      await service.summary('2026-10-22', '2026-10-22');

      expect(prisma.order.findMany.mock.calls[1][0].where.OR[0]).toEqual({
        status: 'PENDING',
        createdAt: { lte: new Date('2026-10-22T11:45:00.000Z') },
      });
    } finally {
      jest.useRealTimers();
    }
  });
});
