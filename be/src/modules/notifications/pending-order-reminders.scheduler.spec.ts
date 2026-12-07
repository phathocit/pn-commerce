import { PendingOrderRemindersScheduler } from './pending-order-reminders.scheduler';

jest.mock('@nestjs/schedule', () => ({ Cron: () => () => undefined }));

describe('PendingOrderRemindersScheduler', () => {
  afterEach(() => jest.useRealTimers());

  it('creates one reminder at the latest due milestone and rechecks the pending order', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-10-22T12:46:00.000Z'));
    const order = {
      id: 'order-1',
      orderCode: 'VNX-1',
      receiverPhone: '0900000000',
      createdAt: new Date('2026-10-22T12:00:00.000Z'),
    };
    const tx = {
      order: { findFirst: jest.fn().mockResolvedValue({ id: order.id }) },
    };
    const prisma = {
      order: { findMany: jest.fn().mockResolvedValue([order]) },
      adminNotification: { findFirst: jest.fn().mockResolvedValue(null) },
      $transaction: jest.fn((callback: (value: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const notifications = {
      updateOrderReminderForAdmins: jest.fn().mockResolvedValue(1),
      publishDedupeKey: jest.fn().mockResolvedValue(undefined),
    };
    const scheduler = new PendingOrderRemindersScheduler(
      prisma as never,
      notifications as never,
    );

    await scheduler.remindPendingOrders();

    expect(tx.order.findFirst).toHaveBeenCalledTimes(1);
    expect(notifications.updateOrderReminderForAdmins).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        title: 'Đơn chờ xác nhận quá 45 phút',
        dedupeKey: 'order-pending-reminder:order-1',
      }),
      'order-pending-reminder:order-1:45m',
    );
    expect(notifications.publishDedupeKey).toHaveBeenCalledWith(
      'order-pending-reminder:order-1',
    );
  });

  it('does not notify if the order is no longer pending when rechecked', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-10-22T12:16:00.000Z'));
    const order = {
      id: 'order-1',
      orderCode: 'VNX-1',
      receiverPhone: '0900000000',
      createdAt: new Date('2026-10-22T12:00:00.000Z'),
    };
    const tx = { order: { findFirst: jest.fn().mockResolvedValue(null) } };
    const prisma = {
      order: { findMany: jest.fn().mockResolvedValue([order]) },
      adminNotification: { findFirst: jest.fn().mockResolvedValue(null) },
      $transaction: jest.fn((callback: (value: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const notifications = {
      updateOrderReminderForAdmins: jest.fn(),
      publishDedupeKey: jest.fn(),
    };
    const scheduler = new PendingOrderRemindersScheduler(
      prisma as never,
      notifications as never,
    );

    await scheduler.remindPendingOrders();

    expect(notifications.updateOrderReminderForAdmins).not.toHaveBeenCalled();
    expect(notifications.publishDedupeKey).not.toHaveBeenCalled();
  });

  it('does not repeat the same reminder stage on the next cron run', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-10-22T12:16:00.000Z'));
    const order = {
      id: 'order-1',
      orderCode: 'VNX-1',
      receiverPhone: '0900000000',
      createdAt: new Date('2026-10-22T12:00:00.000Z'),
    };
    const prisma = {
      order: { findMany: jest.fn().mockResolvedValue([order]) },
      adminNotification: {
        findFirst: jest
          .fn()
          .mockResolvedValue({ title: 'Đơn chờ xác nhận quá 15 phút' }),
      },
      $transaction: jest.fn(),
    };
    const notifications = {
      updateOrderReminderForAdmins: jest.fn(),
      publishDedupeKey: jest.fn(),
    };
    const scheduler = new PendingOrderRemindersScheduler(
      prisma as never,
      notifications as never,
    );

    await scheduler.remindPendingOrders();

    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(notifications.updateOrderReminderForAdmins).not.toHaveBeenCalled();
  });
});
