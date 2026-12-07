import { LowStockNotificationsScheduler } from './low-stock-notifications.scheduler';

jest.mock('@nestjs/schedule', () => ({ Cron: () => () => undefined }));

describe('LowStockNotificationsScheduler', () => {
  it('alerts only for active tracked variants at five or fewer available units', async () => {
    const tx = {};
    const prisma = {
      productVariant: { findMany: jest.fn().mockResolvedValue([
        { id: 'low', sku: 'LOW', product: { id: 'product-1', name: 'Sản phẩm sắp hết' }, inventories: [{ quantity: 8, reservedQuantity: 4 }] },
        { id: 'healthy', sku: 'OK', product: { id: 'product-2', name: 'Sản phẩm đủ hàng' }, inventories: [{ quantity: 10, reservedQuantity: 2 }] },
      ]) },
      $transaction: jest.fn((callback: (value: typeof tx) => unknown) => callback(tx)),
    };
    const notifications = {
      recordForAdmins: jest.fn().mockResolvedValue(1),
      publishDedupeKey: jest.fn().mockResolvedValue(undefined),
    };
    const scheduler = new LowStockNotificationsScheduler(prisma as never, notifications as never);

    await scheduler.notifyLowStockVariants();

    expect(prisma.productVariant.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { inventoryMode: 'TRACKED', status: 'ACTIVE', deletedAt: null, product: { status: 'PUBLISHED', deletedAt: null } },
    }));
    expect(notifications.recordForAdmins).toHaveBeenCalledTimes(1);
    expect(notifications.recordForAdmins).toHaveBeenCalledWith(tx, expect.objectContaining({
      type: 'LOW_STOCK', body: expect.stringContaining('còn khả dụng 4'), href: expect.stringContaining('/admin/inventory?sku='),
    }));
    expect(notifications.publishDedupeKey).toHaveBeenCalledTimes(1);
  });
});
