import { AhamoveService } from './ahamove.service';

jest.mock('@nestjs/schedule', () => ({ Cron: () => () => undefined, CronExpression: {} }));

describe('Ahamove webhook', () => {
  const prisma = {
    logisticsIntegrationSettings: { findUnique: jest.fn(), upsert: jest.fn() },
    orderShipment: { findFirst: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
    orderEvent: { create: jest.fn() },
    $transaction: jest.fn(async (callback: (tx: unknown) => unknown) => callback(prisma)),
  };
  const config = { get: jest.fn(() => '11'.repeat(32)) };
  const chatGateway = { emitShipmentUpdate: jest.fn() };
  const notifications = {
    recordForAdmins: jest.fn().mockResolvedValue(undefined),
    publishDedupeKey: jest.fn().mockResolvedValue(undefined),
  };
  const service = new AhamoveService(prisma as never, config as never, {} as never, chatGateway as never, notifications as never);

  beforeEach(() => jest.clearAllMocks());

  async function configuredSecret() {
    prisma.logisticsIntegrationSettings.upsert.mockResolvedValue({});
    const result = await service.createWebhookSecret('admin-1');
    const saved = prisma.logisticsIntegrationSettings.upsert.mock.calls[0][0].create;
    prisma.logisticsIntegrationSettings.findUnique.mockResolvedValue(saved);
    return result.secret;
  }

  it('rejects missing or incorrect shared header before processing the callback', async () => {
    await configuredSecret();
    await expect(service.handleWebhook({ _id: 'ORDER', status: 'CANCELLED' }, 'wrong-secret')).rejects.toThrow('không được xác thực');
    expect(prisma.orderShipment.findFirst).not.toHaveBeenCalled();
  });

  it('updates directly from the authenticated callback body without refetching Ahamove', async () => {
    const secret = await configuredSecret();
    prisma.orderShipment.findFirst.mockResolvedValue({ id: 'shipment-1', orderId: 'order-1', status: 'CREATED', subStatus: null, deliveryStatus: null, deliveryFailureComment: null, deliveryFailedAt: null, cancelByUser: null, cancelComment: null, order: { orderCode: 'VNX-100' } });
    prisma.orderShipment.updateMany.mockResolvedValue({ count: 1 });
    prisma.orderShipment.update.mockResolvedValue({});
    const detail = jest.spyOn(service, 'detail');

    await expect(service.handleWebhook({ _id: '26GM20CW', status: 'CANCELLED', cancel_by_user: false, cancel_code: 'system_auto_cancel_no_driver_accepted' }, secret))
      .resolves.toEqual({ success: true, updated: true });
    expect(detail).not.toHaveBeenCalled();
    expect(prisma.orderShipment.findFirst).toHaveBeenCalledWith({
      where: { provider: 'AHAMOVE', externalId: '26GM20CW' }, select: { id: true, orderId: true, status: true, subStatus: true, deliveryStatus: true, deliveryFailureComment: true, deliveryFailedAt: true, cancelByUser: true, cancelComment: true, order: { select: { orderCode: true } } },
    });
    expect(prisma.orderShipment.updateMany).toHaveBeenCalledWith({
      where: { id: 'shipment-1', status: 'CREATED', subStatus: null, deliveryStatus: null, deliveryFailureComment: null, deliveryFailedAt: null },
      data: { status: 'CANCELLED', subStatus: null, deliveryStatus: null, cancelByUser: false, cancelComment: 'system_auto_cancel_no_driver_accepted', deliveryFailureComment: null, deliveryFailedAt: null, lastSyncedAt: expect.any(Date), lastError: null },
    });
    expect(prisma.orderEvent.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ type: 'SHIPMENT_STATUS_CHANGED', source: 'AHAMOVE' }) }));
    expect(chatGateway.emitShipmentUpdate).toHaveBeenCalledWith(expect.objectContaining({
      orderId: 'order-1', orderCode: 'VNX-100', provider: 'AHAMOVE', externalId: '26GM20CW', status: 'CANCELLED',
      cancelByUser: false, cancelComment: 'system_auto_cancel_no_driver_accepted', lastSyncedAt: expect.any(Date),
    }));
    expect(notifications.recordForAdmins).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({ type: 'ORDER_ISSUE', title: expect.stringContaining('Ahamove'), href: '/admin/orders/order-1' }),
    );
    expect(notifications.publishDedupeKey).toHaveBeenCalledWith(expect.stringContaining('shipment:shipment-1:'));
  });

  it('accepts Ahamove status names containing spaces such as IN PROCESS', async () => {
    const secret = await configuredSecret();
    prisma.orderShipment.findFirst.mockResolvedValue({ id: 'shipment-1', orderId: 'order-1', status: 'CREATED', subStatus: null, deliveryStatus: null, deliveryFailureComment: null, deliveryFailedAt: null, cancelByUser: null, cancelComment: null, order: { orderCode: 'VNX-100' } });
    prisma.orderShipment.updateMany.mockResolvedValue({ count: 1 });
    prisma.orderShipment.update.mockResolvedValue({});

    await expect(service.handleWebhook({ _id: '26140D7Z', status: 'IN PROCESS' }, secret))
      .resolves.toEqual({ success: true, updated: true });
    expect(prisma.orderShipment.updateMany).toHaveBeenCalledWith({
      where: { id: 'shipment-1', status: 'CREATED', subStatus: null, deliveryStatus: null, deliveryFailureComment: null, deliveryFailedAt: null },
      data: { status: 'IN PROCESS', subStatus: null, deliveryStatus: null, cancelByUser: null, cancelComment: null, deliveryFailureComment: null, deliveryFailedAt: null, lastSyncedAt: expect.any(Date), lastError: null },
    });
    expect(chatGateway.emitShipmentUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: 'IN PROCESS' }));
  });

  it('stores Ahamove sub-status, failed destination, and cancellation details as separate shipment state', async () => {
    const secret = await configuredSecret();
    prisma.orderShipment.findFirst.mockResolvedValue({ id: 'shipment-1', orderId: 'order-1', status: 'IN PROCESS', subStatus: null, deliveryStatus: null, deliveryFailureComment: null, deliveryFailedAt: null, cancelByUser: null, cancelComment: null, order: { orderCode: 'VNX-100' } });
    prisma.orderShipment.updateMany.mockResolvedValue({ count: 1 });

    await expect(service.handleWebhook({ _id: '26GM20CW', status: 'COMPLETED', sub_status: 'IN_RETURN',
      path: [{ status: 'PICKED UP' }, { status: 'FAILED', fail_comment: 'supplier_receipient_doesnt_pickup_phone', fail_time: 1791274188.276 }] }, secret))
      .resolves.toEqual({ success: true, updated: true });
    expect(prisma.orderShipment.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      status: 'COMPLETED', subStatus: 'IN_RETURN', deliveryStatus: 'FAILED', cancelByUser: null, cancelComment: null,
      deliveryFailureComment: 'supplier_receipient_doesnt_pickup_phone', deliveryFailedAt: new Date(1791274188276),
    }) }));
    expect(notifications.recordForAdmins).toHaveBeenCalledWith(prisma, expect.objectContaining({ type: 'ORDER_ISSUE', body: expect.stringContaining('supplier_receipient_doesnt_pickup_phone') }));
    expect(prisma.orderEvent.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ message: expect.stringContaining('Lý do giao thất bại: supplier_receipient_doesnt_pickup_phone') }) }));
    expect(chatGateway.emitShipmentUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: 'COMPLETED', subStatus: 'IN_RETURN', deliveryStatus: 'FAILED' }));
  });

  it('ignores authenticated callbacks for unknown shipments', async () => {
    const secret = await configuredSecret();
    prisma.orderShipment.findFirst.mockResolvedValue(null);
    await expect(service.handleWebhook({ _id: 'UNKNOWN', status: 'COMPLETED' }, secret))
      .resolves.toEqual({ success: true, ignored: true });
    expect(prisma.orderShipment.update).not.toHaveBeenCalled();
    expect(chatGateway.emitShipmentUpdate).not.toHaveBeenCalled();
  });

  it('does not notify again when the provider repeats the current status', async () => {
    const secret = await configuredSecret();
    prisma.orderShipment.findFirst.mockResolvedValue({
      id: 'shipment-1',
      orderId: 'order-1',
      status: 'DELIVERED',
      order: { orderCode: 'VNX-100' },
    });

    await expect(service.handleWebhook({ _id: '26GM20CW', status: 'DELIVERED' }, secret))
      .resolves.toEqual({ success: true, updated: false });

    expect(notifications.recordForAdmins).not.toHaveBeenCalled();
    expect(notifications.publishDedupeKey).not.toHaveBeenCalled();
    expect(chatGateway.emitShipmentUpdate).not.toHaveBeenCalled();
  });
});

describe('Ahamove API error details', () => {
  const prisma = { logisticsIntegrationSettings: { findUnique: jest.fn() } };
  const service = new AhamoveService(prisma as never, { get: jest.fn() } as never, {} as never, {} as never, {} as never);
  const internals = service as unknown as {
    credentials: () => Promise<unknown>;
    token: () => Promise<string>;
    orderBody: () => Promise<Record<string, unknown>>;
    request: (credentials: unknown, path: string, method?: string, body?: unknown) => Promise<unknown>;
  };

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(internals, 'credentials').mockResolvedValue({} as never);
    jest.spyOn(internals, 'token').mockResolvedValue('test-token');
  });

  it('includes Ahamove error code and message from a non-2xx response', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue({
      status: 400, ok: false, text: async () => JSON.stringify({ error: 'OUT_OF_COVERAGE', message: 'Address is outside service area' }),
    } as Response);

    await expect(internals.request({}, '/orders/estimates', 'POST', {}))
      .rejects.toThrow('HTTP 400) · OUT_OF_COVERAGE · Address is outside service area');
  });

  it('uses a readable fallback when Ahamove returns no error body', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue({ status: 406, ok: false, text: async () => '' } as Response);

    await expect(internals.request({}, '/orders/estimates', 'POST', {}))
      .rejects.toThrow('HTTP 406) · Không có mô tả lỗi từ Ahamove');
  });

  it('includes the service-specific reason when estimates succeed but that service has no fee', async () => {
    jest.spyOn(internals, 'orderBody').mockResolvedValue({ service_id: 'SGN-BIKE', requests: [] });
    jest.spyOn(global, 'fetch').mockResolvedValue({
      status: 200, ok: true, text: async () => JSON.stringify([
        { service_id: 'SGN-BIKE', error_code: 'NO_ROUTE', message: 'Cannot find route for this destination' },
      ]),
    } as Response);

    await expect(service.estimate({} as never))
      .rejects.toThrow('Ahamove chưa báo được phí: NO_ROUTE · Cannot find route for this destination');
  });
});
