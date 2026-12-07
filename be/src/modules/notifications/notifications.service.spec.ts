import { NotificationsService } from './notifications.service';

describe('NotificationsService Telegram routing', () => {
  const makeService = (telegramEnabled = true, preferences = {}) => {
    const prisma = {
      chatTelegramSettings: { findUnique: jest.fn().mockResolvedValue({
        enabled: telegramEnabled, notifyConsultations: true, notifyOrders: true,
        notifyPayments: true, notifyShipping: true, notifySystem: true, notifyReviews: true, ...preferences,
      }) },
    } as any;
    const gateway = { emitToAdmin: jest.fn() } as any;
    const config = { get: jest.fn() } as any;
    const service = new NotificationsService(prisma, gateway, config);
    const tx = {
      user: { findMany: jest.fn().mockResolvedValue([{ id: 'admin-1' }]) },
      adminNotification: {
        createMany: jest.fn().mockResolvedValue({ count: 1 }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      chatTelegramSettings: { findUnique: jest.fn().mockResolvedValue({
        enabled: telegramEnabled, notifyConsultations: true, notifyOrders: true,
        notifyPayments: true, notifyShipping: true, notifySystem: true, notifyReviews: true, ...preferences,
      }) },
      adminTelegramDelivery: { createMany: jest.fn().mockResolvedValue({ count: 1 }) },
    } as any;
    return { service, tx };
  };

  it('queues consultation requests to their own Telegram topic', async () => {
    const { service, tx } = makeService();
    await service.recordForAdmins(tx, {
      type: 'CONSULTATION_REQUEST', title: 'Yêu cầu tư vấn mới', body: 'Khách hàng · Bảo mật',
      href: '/admin/consultations', dedupeKey: 'consultation:1:new',
    });
    expect(tx.adminTelegramDelivery.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ dedupeKey: 'consultation:1:new', topicKey: 'CONSULTATIONS' })],
      skipDuplicates: true,
    });
  });

  it('queues new product reviews to their own Telegram topic', async () => {
    const { service, tx } = makeService();
    await service.recordForAdmins(tx, {
      type: 'PRODUCT_REVIEW', title: 'Đánh giá mới: RAM', body: '4/5 · Sản phẩm tốt',
      href: '/admin/product-reviews?reviewId=review-1', dedupeKey: 'product-review:review-1:new',
    });
    expect(tx.adminTelegramDelivery.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ dedupeKey: 'product-review:review-1:new', topicKey: 'REVIEWS' })],
      skipDuplicates: true,
    });
  });

  it('updates one persistent order reminder and queues each reminder stage once', async () => {
    const { service, tx } = makeService();
    await service.updateOrderReminderForAdmins(tx, {
      type: 'ORDER_ISSUE', title: 'Đơn chờ xác nhận quá 15 phút', body: 'VNX-1',
      href: '/admin/orders/1', dedupeKey: 'order-pending-reminder:1',
    }, 'order-pending-reminder:1:15m');

    expect(tx.adminNotification.createMany).toHaveBeenCalledWith(expect.objectContaining({
      data: [expect.objectContaining({ dedupeKey: 'order-pending-reminder:1' })], skipDuplicates: true,
    }));
    expect(tx.adminNotification.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ readAt: null, title: 'Đơn chờ xác nhận quá 15 phút' }),
    }));
    expect(tx.adminTelegramDelivery.createMany).toHaveBeenCalledWith(expect.objectContaining({
      data: [expect.objectContaining({ dedupeKey: 'order-pending-reminder:1:15m' })], skipDuplicates: true,
    }));
  });

  it('honors the dedicated review topic setting', async () => {
    const disabledTopic = makeService(true, { notifyReviews: false });
    await disabledTopic.service.recordForAdmins(disabledTopic.tx, {
      type: 'PRODUCT_REVIEW', title: 'Đánh giá mới: RAM', body: '4/5',
      href: '/admin/product-reviews?reviewId=review-2', dedupeKey: 'product-review:review-2:new',
    });
    expect(disabledTopic.tx.adminTelegramDelivery.createMany).not.toHaveBeenCalled();
  });

  it('routes VNPay failures and shipment events to separate topics', async () => {
    const { service, tx } = makeService();
    await service.recordForAdmins(tx, {
      type: 'ORDER_ISSUE', title: 'Đơn hàng thanh toán VNPay thất bại', body: 'VNX-1', href: '/admin/orders/1', dedupeKey: 'vnpay:1',
    });
    expect(tx.adminTelegramDelivery.createMany).toHaveBeenLastCalledWith({
      data: [expect.objectContaining({ topicKey: 'PAYMENTS' })], skipDuplicates: true,
    });
    await service.recordForAdmins(tx, {
      type: 'SHIPMENT_STATUS', title: 'GHN cập nhật vận đơn VNX-1', body: 'Đang giao', href: '/admin/orders/1', dedupeKey: 'shipment:1',
    });
    expect(tx.adminTelegramDelivery.createMany).toHaveBeenLastCalledWith({
      data: [expect.objectContaining({ topicKey: 'SHIPPING' })], skipDuplicates: true,
    });
  });

  it('does not enqueue Telegram notifications when disabled for the group or event', async () => {
    const disabledGroup = makeService(false);
    await disabledGroup.service.recordForAdmins(disabledGroup.tx, {
      type: 'ORDER_CREATED', title: 'Đơn hàng mới', body: 'VNX-1', href: '/admin/orders/1', dedupeKey: 'order:1',
    });
    expect(disabledGroup.tx.adminTelegramDelivery.createMany).not.toHaveBeenCalled();

    const disabledType = makeService(true, { notifyConsultations: false });
    await disabledType.service.recordForAdmins(disabledType.tx, {
      type: 'CONSULTATION_REQUEST', title: 'Yêu cầu tư vấn mới', body: 'Khách hàng', href: '/admin/consultations', dedupeKey: 'consultation:2',
    });
    expect(disabledType.tx.adminTelegramDelivery.createMany).not.toHaveBeenCalled();
  });

  it('does not route individual chat messages to the general notification topics', async () => {
    const { service, tx } = makeService();
    await service.recordForAdmins(tx, {
      type: 'CHAT_MESSAGE', title: 'Tin nhắn mới', body: 'Khách hàng', href: '/admin/chat', dedupeKey: 'chat:1',
    });
    expect(tx.adminTelegramDelivery.createMany).not.toHaveBeenCalled();
  });
});
