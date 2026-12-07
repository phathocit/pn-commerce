import { OrderConfirmationService } from './order-confirmation.service';

jest.mock('@nestjs/schedule', () => ({
  Cron: () => () => undefined,
  CronExpression: { EVERY_MINUTE: '* * * * *' },
}));

const order = {
  id: 'order-1',
  userId: 'user-1',
  orderCode: 'VNX-TEST-1',
  status: 'PENDING',
  receiverName: 'Khách hàng',
  receiverEmail: 'customer@example.com',
  receiverPhone: '0900000000',
  shippingAddress: '1 Đường A, Phường B, Hà Nội',
  createdAt: new Date('2026-10-06T00:00:00Z'),
  payment: { method: 'COD', status: 'PENDING' },
  items: [{ productSnapshot: { productName: 'Sản phẩm A' }, quantity: 2, unitPrice: 100000, subtotal: 200000 }],
  subtotal: 200000,
  vatAmount: 20000,
  shippingFee: 20000,
  totalAmount: 240000,
  invoiceRequested: true,
};

describe('OrderConfirmationService', () => {
  const originalSiteUrl = process.env.PUBLIC_SITE_URL;

  beforeEach(() => { process.env.PUBLIC_SITE_URL = 'https://store.example.test'; });
  afterAll(() => {
    if (originalSiteUrl === undefined) delete process.env.PUBLIC_SITE_URL;
    else process.env.PUBLIC_SITE_URL = originalSiteUrl;
  });

  it('claims and sends a confirmation once when two workers try the same order', async () => {
    const prisma = {
      orderConfirmationEmail: {
        updateMany: jest.fn().mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({ attempts: 1 }),
      },
      order: { findUnique: jest.fn().mockResolvedValue(order) },
      orderEvent: { create: jest.fn().mockResolvedValue({}) },
      $transaction: jest.fn(async (callback: (tx: unknown) => unknown) => callback({})),
    };
    const mail = { sendOrderConfirmation: jest.fn().mockResolvedValue(undefined) };
    const notifications = { recordForAdmins: jest.fn().mockResolvedValue(0), publishDedupeKey: jest.fn().mockResolvedValue(undefined) };
    const reviews = { createGuestReviewToken: jest.fn() };
    const service = new OrderConfirmationService(prisma as never, mail as never, notifications as never, reviews as never);

    await service.dispatchForOrder(order.id);
    await service.dispatchForOrder(order.id);

    expect(mail.sendOrderConfirmation).toHaveBeenCalledTimes(1);
    expect(mail.sendOrderConfirmation).toHaveBeenCalledWith(expect.objectContaining({
      orderCode: order.orderCode,
      vatAmount: 20000,
      totalAmount: 240000,
      invoiceRequested: true,
      orderUrl: 'https://store.example.test/tai-khoan/?tab=orders',
    }));
  });

  it('keeps a failed send pending for retry', async () => {
    const prisma = {
      orderConfirmationEmail: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({ attempts: 1 }),
      },
      order: { findUnique: jest.fn().mockResolvedValue(order) },
      orderEvent: { create: jest.fn().mockResolvedValue({}) },
      $transaction: jest.fn(async (callback: (tx: unknown) => unknown) => callback({})),
    };
    const mail = { sendOrderConfirmation: jest.fn().mockRejectedValue(new Error('SMTP unavailable')) };
    const notifications = { recordForAdmins: jest.fn().mockResolvedValue(0), publishDedupeKey: jest.fn().mockResolvedValue(undefined) };
    const reviews = { createGuestReviewToken: jest.fn() };
    const service = new OrderConfirmationService(prisma as never, mail as never, notifications as never, reviews as never);

    await service.dispatchForOrder(order.id);

    expect(prisma.orderConfirmationEmail.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: 'PENDING', lastError: 'SMTP unavailable' }),
    }));
  });

  it('stops retrying permanent SMTP recipient rejections', async () => {
    const prisma = {
      orderConfirmationEmail: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({ attempts: 1 }),
      },
      order: { findUnique: jest.fn().mockResolvedValue(order) },
      orderEvent: { create: jest.fn().mockResolvedValue({}) },
      $transaction: jest.fn(async (callback: (tx: unknown) => unknown) => callback({})),
    };
    const smtpError = Object.assign(new Error('Recipient unknown'), { responseCode: 550 });
    const mail = { sendOrderConfirmation: jest.fn().mockRejectedValue(smtpError) };
    const notifications = { recordForAdmins: jest.fn().mockResolvedValue(1), publishDedupeKey: jest.fn().mockResolvedValue(undefined) };
    const reviews = { createGuestReviewToken: jest.fn() };
    const service = new OrderConfirmationService(prisma as never, mail as never, notifications as never, reviews as never);

    await service.dispatchForOrder(order.id);

    expect(prisma.orderConfirmationEmail.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: 'FAILED', lockedUntil: null, lastError: 'Recipient unknown' }),
    }));
    expect(notifications.recordForAdmins).toHaveBeenCalledWith({}, expect.objectContaining({
      title: 'Email xác nhận đơn không gửi được', dedupeKey: `order:confirmation-email-failed:${order.id}:terminal`,
    }));
  });

  it('sends and records an order cancellation email once the order is cancelled', async () => {
    const event = { id: 'outbox-1', attempts: 0 };
    const prisma = {
      outboxEvent: {
        findFirst: jest.fn().mockResolvedValue(event),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest.fn().mockResolvedValue({}),
      },
      emailDelivery: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      order: { findUnique: jest.fn().mockResolvedValue({ ...order, status: 'CANCELLED', userId: 'user-1', cancelledAt: new Date(), cancelNote: 'Khách yêu cầu hủy' }) },
      orderEvent: { create: jest.fn().mockResolvedValue({}) },
      $transaction: jest.fn().mockResolvedValue([]),
    };
    const mail = { sendOrderConfirmation: jest.fn(), sendOrderCancellation: jest.fn().mockResolvedValue(undefined) };
    const notifications = { recordForAdmins: jest.fn().mockResolvedValue(0), publishDedupeKey: jest.fn().mockResolvedValue(undefined) };
    const reviews = { createGuestReviewToken: jest.fn() };
    const service = new OrderConfirmationService(prisma as never, mail as never, notifications as never, reviews as never);

    await service.dispatchCancellationEmail(order.id);

    expect(mail.sendOrderCancellation).toHaveBeenCalledWith(expect.objectContaining({
      orderCode: order.orderCode,
      receiverEmail: order.receiverEmail,
      cancelNote: 'Khách yêu cầu hủy',
      orderUrl: 'https://store.example.test/tai-khoan/?tab=orders',
    }));
    expect(prisma.outboxEvent.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'PROCESSED' }) }));
    expect(prisma.emailDelivery.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'SENT' }) }));
  });

  it('sends one signed review link for every distinct product in a completed guest order', async () => {
    const event = { id: 'outbox-review', attempts: 0 };
    const guestOrder = {
      ...order, userId: null, status: 'COMPLETED',
      items: [
        { id: 'item-1', variant: { product: { id: 'product-1', name: 'RAM A', slug: 'ram-a' } } },
        { id: 'item-2', variant: { product: { id: 'product-2', name: 'SSD B', slug: 'ssd-b' } } },
        { id: 'item-3', variant: { product: { id: 'product-1', name: 'RAM A', slug: 'ram-a' } } },
      ],
    };
    const prisma = {
      outboxEvent: {
        findFirst: jest.fn().mockResolvedValue(event),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest.fn().mockResolvedValue({}),
      },
      emailDelivery: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      order: { findUnique: jest.fn().mockResolvedValue(guestOrder) },
      orderEvent: { create: jest.fn().mockResolvedValue({}) },
      $transaction: jest.fn().mockResolvedValue([]),
    };
    const mail = { sendGuestProductReviewInvitation: jest.fn().mockResolvedValue(undefined) };
    const notifications = { recordForAdmins: jest.fn(), publishDedupeKey: jest.fn() };
    const reviews = { createGuestReviewToken: jest.fn((orderId: string, itemId: string) => `token-${orderId}-${itemId}`) };
    const service = new OrderConfirmationService(prisma as never, mail as never, notifications as never, reviews as never);

    await service.dispatchGuestProductReviewEmail(order.id);

    expect(mail.sendGuestProductReviewInvitation).toHaveBeenCalledWith(expect.objectContaining({
      orderCode: order.orderCode,
      items: [
        { name: 'RAM A', url: expect.stringContaining('token-order-1-item-1') },
        { name: 'SSD B', url: expect.stringContaining('token-order-1-item-2') },
      ],
    }));
    expect(reviews.createGuestReviewToken).toHaveBeenCalledTimes(2);
  });
});
