import { OrderService } from './order.service';

jest.mock('../order-confirmation/order-confirmation.service', () => ({ OrderConfirmationService: class {} }));

describe('OrderService carrier cancellation', () => {
  const prisma = {
    order: { findUnique: jest.fn(), findUniqueOrThrow: jest.fn(), findMany: jest.fn(), count: jest.fn(), groupBy: jest.fn() }, orderShipment: { update: jest.fn(), updateMany: jest.fn(), groupBy: jest.fn() },
    orderEvent: { create: jest.fn() }, $queryRaw: jest.fn(), $transaction: jest.fn(),
    inventory: { findUniqueOrThrow: jest.fn(), updateMany: jest.fn() }, stockMovement: { create: jest.fn() },
    orderInventoryReservation: { update: jest.fn() },
  };
  const logistics = { cancelGhnShipment: jest.fn(), resolveCheckoutAddress: jest.fn(), checkoutShippingFallbackFee: jest.fn(), createGhnShipment: jest.fn() };
  const ahamove = { cancel: jest.fn(), detail: jest.fn(), findByTracking: jest.fn(), create: jest.fn() };
  const confirmations = { enqueueCancellation: jest.fn().mockResolvedValue(undefined), dispatchCancellationEmail: jest.fn().mockResolvedValue(undefined) };
  const service = new OrderService(prisma as never, {} as never, logistics as never, ahamove as never, confirmations as never, {} as never);
  const cancelCarrierShipment = (service as unknown as { cancelCarrierShipment: (id: string) => Promise<void> }).cancelCarrierShipment.bind(service);

  beforeEach(() => { jest.clearAllMocks(); prisma.order.groupBy.mockResolvedValue([]); });

  it('rounds product VAT to whole VND per line item', () => {
    const calculateVatAmount = (service as unknown as { calculateVatAmount: (subtotal: number, vatRate: number) => number }).calculateVatAmount.bind(service);
    expect(calculateVatAmount(100_000, 10)).toBe(10_000);
    expect(calculateVatAmount(99_999, 10)).toBe(10_000);
    expect(calculateVatAmount(100_000, 0)).toBe(0);
  });

  it('creates a guest order without attaching it to an account', async () => {
    const address = { addressFormat: 'CURRENT', provinceCode: '202', provinceName: 'Hồ Chí Minh',
      districtCode: null, districtName: null, wardCode: '20101', wardName: 'Phường Chợ Quán' };
    logistics.resolveCheckoutAddress.mockResolvedValue(address);
    logistics.checkoutShippingFallbackFee.mockResolvedValue({ addressFormat: 'CURRENT', provinceCode: '202', provinceName: 'Hồ Chí Minh', fee: 30000 });
    prisma.order.findUnique.mockResolvedValue(null);
    const createdOrder = { id: 'order-1', orderCode: 'VNX-1', status: 'PENDING', totalAmount: 140000,
      expiresAt: null, payment: { method: 'COD', status: 'PENDING', id: 'payment-1', createdAt: new Date() }, items: [] };
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      productVariant: { findMany: jest.fn().mockResolvedValue([{ id: 'variant-1', status: 'ACTIVE', pricingMode: 'FIXED', price: 100000,
        inventoryMode: 'ORDER_ON_REQUEST', shippingWeightGrams: null, shippingLengthCm: null, shippingWidthCm: null, shippingHeightCm: null,
        product: { id: 'product-1', name: 'RAM', slug: 'ram', status: 'PUBLISHED', deletedAt: null, vatRate: 10, brand: null, images: [] },
        optionValues: [], sku: 'RAM-1' }]) },
      order: { create: jest.fn().mockResolvedValue(createdOrder) },
      orderEvent: { create: jest.fn().mockResolvedValue({}) },
    };
    prisma.$transaction.mockImplementation((callback: (client: typeof tx) => Promise<unknown>) => callback(tx));
    const confirmations = { enqueue: jest.fn(), dispatchForOrder: jest.fn().mockResolvedValue(undefined) };
    const notifications = { recordForAdmins: jest.fn(), publishDedupeKey: jest.fn().mockResolvedValue(undefined) };
    const orderService = new OrderService(prisma as never, {} as never, logistics as never, ahamove as never,
      confirmations as never, notifications as never);

    await orderService.create(undefined, {
      idempotencyKey: '00000000-0000-4000-8000-000000000001', paymentMethod: 'COD', shippingProvider: 'MANUAL',
      expectedShippingFee: 30000, items: [{ variantId: 'variant-1', quantity: 1, expectedUnitPrice: 100000 }],
      receiverName: 'Nguyễn An', receiverPhone: '0900000000', receiverEmail: 'an@example.com',
      shippingAddressFormat: 'CURRENT', shippingProvinceCode: '202', shippingWardCode: '20101', shippingAddressDetail: 'Số 1',
    });

    expect(tx.order.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        userId: null,
        customerShippingAddress: 'Số 1, Phường Chợ Quán, Hồ Chí Minh',
      }),
    }));
    expect(tx.orderEvent.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ source: 'CUSTOMER', actorId: null }),
    }));
  });

  it('retries guest order creation after a PostgreSQL serialization conflict', async () => {
    logistics.resolveCheckoutAddress.mockResolvedValue({
      addressFormat: 'CURRENT', provinceCode: '202', provinceName: 'H? Ch� Minh',
      districtCode: null, districtName: null, wardCode: '20101', wardName: 'Phu?ng Ch? Qu�n',
    });
    logistics.checkoutShippingFallbackFee.mockResolvedValue(null);
    prisma.order.findUnique.mockResolvedValue(null);
    const order = {
      id: 'order-after-retry', orderCode: 'VNX-RETRY', status: 'PENDING', totalAmount: 11000,
      expiresAt: null, payment: { method: 'COD', status: 'PENDING', id: 'payment-retry', createdAt: new Date() }, items: [],
    };
    prisma.$transaction
      .mockRejectedValueOnce({
        code: 'P2010',
        meta: { driverAdapterError: { cause: { originalCode: '40001', kind: 'TransactionWriteConflict' } } },
      })
      .mockResolvedValueOnce(order);
    const confirmations = { dispatchForOrder: jest.fn().mockResolvedValue(undefined) };
    const notifications = { publishDedupeKey: jest.fn().mockResolvedValue(undefined) };
    const orderService = new OrderService(prisma as never, {} as never, logistics as never, ahamove as never,
      confirmations as never, notifications as never);

    try {
      const result = await orderService.create(undefined, {
        idempotencyKey: '00000000-0000-4000-8000-000000000002', paymentMethod: 'COD', requiresShippingConfirmation: true,
        items: [{ variantId: 'variant-1', quantity: 1, expectedUnitPrice: 10000 }],
        receiverName: 'Nguy?n An', receiverPhone: '0900000000', receiverEmail: 'an@example.com',
        shippingAddressFormat: 'CURRENT', shippingProvinceCode: '202', shippingWardCode: '20101', shippingAddressDetail: 'S? 1',
      });

      expect(prisma.$transaction).toHaveBeenCalledTimes(2);
      expect(result).toBe(order);
    } finally {
      prisma.$transaction.mockReset();
    }
  });

  it('filters the admin order list by failed confirmation email status', async () => {
    prisma.order.findMany.mockResolvedValue([]);
    prisma.order.count.mockResolvedValue(0);
    prisma.order.groupBy.mockResolvedValue([]);

    const result = await service.listAdmin({ confirmationEmailStatus: 'FAILED' });

    expect(prisma.order.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { confirmationEmail: { is: { status: 'FAILED' } } },
      include: expect.objectContaining({ confirmationEmail: { select: { status: true, attempts: true, lastError: true } } }),
    }));
    expect(result.meta).toEqual({ page: 1, limit: 20, total: 0, totalPages: 0, summary: { PENDING: 0, CONFIRMED: 0, SHIPPING: 0, COMPLETED: 0, CANCELLED: 0 }, shipmentSummary: [] });
  });

  it('searches the current customer order history by order code', async () => {
    prisma.order.findMany.mockResolvedValue([]);
    prisma.order.count.mockResolvedValue(0);

    await service.listMine('user-1', { q: ' VNX-123 ' });

    expect(prisma.order.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: 'user-1', OR: [
        { orderCode: { contains: 'VNX-123', mode: 'insensitive' } },
        { items: { some: { productSnapshot: { path: ['productName'], string_contains: 'VNX-123', mode: 'insensitive' } } } },
        { items: { some: { productSnapshot: { path: ['sku'], string_contains: 'VNX-123', mode: 'insensitive' } } } },
      ] },
      skip: 0, take: 10,
    }));
    expect(prisma.order.count).toHaveBeenCalledWith({
      where: { userId: 'user-1', OR: [
        { orderCode: { contains: 'VNX-123', mode: 'insensitive' } },
        { items: { some: { productSnapshot: { path: ['productName'], string_contains: 'VNX-123', mode: 'insensitive' } } } },
        { items: { some: { productSnapshot: { path: ['sku'], string_contains: 'VNX-123', mode: 'insensitive' } } } },
      ] },
    });
  });

  it('filters customer order history by status', async () => {
    prisma.order.findMany.mockResolvedValue([]);
    prisma.order.count.mockResolvedValue(0);
    prisma.order.groupBy.mockResolvedValue([
      { status: 'PENDING', _count: { _all: 2 } },
      { status: 'SHIPPING', _count: { _all: 4 } },
    ]);

    const result = await service.listMine('user-1', { status: 'SHIPPING' });

    expect(prisma.order.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: 'user-1', status: 'SHIPPING' } }));
    expect(prisma.order.count).toHaveBeenCalledWith({ where: { userId: 'user-1', status: 'SHIPPING' } });
    expect(prisma.order.groupBy).toHaveBeenCalledWith({ by: ['status'], where: { userId: 'user-1' }, _count: { _all: true } });
    expect(result.meta.statusSummary).toEqual({ PENDING: 2, CONFIRMED: 0, SHIPPING: 4, COMPLETED: 0, CANCELLED: 0 });
  });

  it('marks completed orders with published products the customer has not reviewed', async () => {
    prisma.order.findMany.mockResolvedValue([
      { id: 'unreviewed', status: 'COMPLETED', items: [{ variant: { product: { status: 'PUBLISHED', reviews: [] } } }] },
      { id: 'reviewed', status: 'COMPLETED', items: [{ variant: { product: { status: 'PUBLISHED', reviews: [{ id: 'review-1' }] } } }] },
      { id: 'pending', status: 'PENDING', items: [{ variant: { product: { status: 'PUBLISHED', reviews: [] } } }] },
    ]);
    prisma.order.count.mockResolvedValue(3);

    const result = await service.listMine('user-1', {});

    expect(result.data.map((order) => order.hasUnreviewedReview)).toEqual([true, false, false]);
  });

  it('filters customer order history by inclusive Vietnam-local calendar dates', async () => {
    prisma.order.findMany.mockResolvedValue([]);
    prisma.order.count.mockResolvedValue(0);

    await service.listMine('user-1', { from: '2026-10-16', to: '2026-10-17' });

    expect(prisma.order.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: 'user-1', createdAt: { gte: new Date('2026-10-15T17:00:00.000Z'), lt: new Date('2026-10-17T17:00:00.000Z') } },
    }));
  });

  it('stores the carrier address privately without changing the customer address or shipping fee', async () => {
    const oldOrder = { id: 'order-1', orderCode: 'VNX-100', status: 'CONFIRMED', shippingProvider: 'MANUAL', shippingFulfillmentMode: 'PENDING_PROVIDER',
      receiverName: 'Nguyễn An', receiverPhone: '0900000000', shippingAddressFormat: 'CURRENT', shippingProvinceCode: '202',
      shippingProvince: 'Hồ Chí Minh', shippingDistrictCode: null, shippingDistrict: null, shippingWardCode: '20101',
      shippingWard: 'Phường Chợ Quán', shippingAddressDetail: 'Số 1', shippingAddress: 'Số 1, Phường Chợ Quán, Hồ Chí Minh',
      shippingLatitude: 10.7, shippingLongitude: 106.6, shippingFee: 35000, shipment: { id: 'shipment-1', adminAddressSnapshot: null } };
    const updatedOrder = { ...oldOrder, shipment: { id: 'shipment-1', adminAddressSnapshot: {
      receiverName: 'Trần An', receiverPhone: '0911111111', addressFormat: 'CURRENT', provinceCode: '202',
      provinceName: 'Hồ Chí Minh', districtCode: null, districtName: null, wardCode: '20102', wardName: 'Phường Bến Thành',
      addressDetail: 'Số 2', fullAddress: 'Số 2, Phường Bến Thành, Hồ Chí Minh', latitude: 10.8, longitude: 106.7,
    } } };
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      order: { findUnique: jest.fn().mockResolvedValue(oldOrder), update: jest.fn(), findUniqueOrThrow: jest.fn().mockResolvedValue(updatedOrder) },
      orderShipment: { update: jest.fn().mockResolvedValue({}) },
      orderEvent: { create: jest.fn().mockResolvedValue({}) }, auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    prisma.$transaction.mockImplementation((callback: (client: typeof tx) => Promise<unknown>) => callback(tx));
    logistics.resolveCheckoutAddress.mockResolvedValue({ addressFormat: 'CURRENT', provinceCode: '202', provinceName: 'Hồ Chí Minh',
      districtCode: null, districtName: null, wardCode: '20102', wardName: 'Phường Bến Thành' });

    const result = await service.updateManualShippingAddress('order-1', 'admin-1', {
      receiverName: 'Trần An', receiverPhone: '0911111111', addressFormat: 'CURRENT', provinceCode: '202',
      wardCode: '20102', addressDetail: 'Số 2', latitude: 10.8, longitude: 106.7,
    });

    expect(result).toBe(updatedOrder);
    expect(tx.orderShipment.update).toHaveBeenCalledWith({ where: { id: 'shipment-1' }, data: { adminAddressSnapshot: expect.objectContaining({
      receiverName: 'Trần An', fullAddress: 'Số 2, Phường Bến Thành, Hồ Chí Minh', latitude: 10.8, longitude: 106.7,
    }) } });
    expect(tx.order.update).not.toHaveBeenCalled();
    expect(tx.order.findUniqueOrThrow).toHaveBeenCalled();
    expect(tx.orderEvent.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ type: 'MANUAL_SHIPPING_ADDRESS_UPDATED' }) }));
    expect(tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      action: 'ORDER_SHIPPING_ADDRESS_UPDATED', before: expect.objectContaining({ receiverPhone: '••••••0000' }), after: expect.objectContaining({ receiverPhone: '••••••1111' }),
    }) }));
  });

  it('returns carrier status counts for the admin shipping view', async () => {
    prisma.order.findMany.mockResolvedValue([]);
    prisma.order.count.mockResolvedValue(0);
    prisma.order.groupBy.mockResolvedValue([]);
    prisma.orderShipment.groupBy.mockResolvedValue([{ provider: 'GHN', status: 'delivered', subStatus: null, deliveryStatus: null, manualStatus: null, _count: { _all: 2 } }]);

    const result = await service.listAdmin({ shippingOnly: 'true' });

    expect(result.meta.shipmentSummary).toEqual([{ provider: 'GHN', status: 'delivered', subStatus: null, deliveryStatus: null, manualStatus: null, count: 2 }]);
  });

  it('scopes shipping status counts to the selected order status', async () => {
    prisma.order.findMany.mockResolvedValue([]);
    prisma.order.count.mockResolvedValue(0);
    prisma.order.groupBy.mockResolvedValue([]);
    prisma.orderShipment.groupBy.mockResolvedValue([]);

    await service.listAdmin({ shippingOnly: 'true', status: 'SHIPPING' });

    expect(prisma.orderShipment.groupBy).toHaveBeenCalledWith(expect.objectContaining({
      where: { order: { status: 'SHIPPING', shippingProvider: { in: ['GHN', 'AHAMOVE', 'MANUAL'] } } },
    }));
  });

  it('does not cancel an Ahamove shipment again after its webhook marked it cancelled', async () => {
    prisma.order.findUnique.mockResolvedValue({ shipment: {
      id: 'shipment-1', provider: 'AHAMOVE', externalId: '26GM20CW', status: 'CANCELLED', environment: 'STAGING',
    } });

    await expect(cancelCarrierShipment('order-1')).resolves.toBeUndefined();

    expect(ahamove.cancel).not.toHaveBeenCalled();
    expect(logistics.cancelGhnShipment).not.toHaveBeenCalled();
    expect(prisma.orderShipment.update).not.toHaveBeenCalled();
  });

  it('persists Ahamove destination failure details during manual synchronization', async () => {
    const failedAt = 1791274188.276;
    prisma.order.findUnique.mockResolvedValue({ shipment: {
      id: 'shipment-1', orderId: 'order-1', provider: 'AHAMOVE', externalId: '26GM20CW', status: 'COMPLETED',
      subStatus: 'IN_RETURN', deliveryStatus: null, deliveryFailureComment: null, deliveryFailedAt: null,
      cancelByUser: null, cancelComment: null, environment: 'STAGING',
    } });
    ahamove.detail.mockResolvedValue({ status: 'COMPLETED', sub_status: 'IN_RETURN', path: [
      { status: 'PICKED UP' }, { status: 'FAILED', fail_comment: 'supplier_receipient_doesnt_pickup_phone', fail_time: failedAt },
    ] });
    prisma.orderShipment.update.mockResolvedValue({});
    prisma.orderEvent.create.mockResolvedValue({});
    prisma.order.findUniqueOrThrow.mockResolvedValue({ id: 'order-1' });

    await service.syncShipment('order-1', 'admin-1');

    expect(prisma.orderShipment.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      deliveryStatus: 'FAILED', deliveryFailureComment: 'supplier_receipient_doesnt_pickup_phone',
      deliveryFailedAt: new Date(failedAt * 1000),
    }) }));
    expect(prisma.orderEvent.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      message: expect.stringContaining('Lý do giao thất bại: supplier_receipient_doesnt_pickup_phone'),
    }) }));
  });

  it('retries GHN creation with the same client order code and the existing shipment row', async () => {
    const order = {
      id: 'order-1', orderCode: 'VNX-ORDER-1', status: 'CONFIRMED', shippingProvider: 'GHN',
      shippingAddressFormat: 'CURRENT', shippingProvince: 'TP. Hồ Chí Minh', shippingDistrict: null,
      shippingWard: 'Phường 1', shippingAddressDetail: 'Số 1', receiverName: 'Nguyen An', receiverPhone: '0900000000',
      payment: { method: 'COD' }, subtotal: 100000, totalAmount: 125000,
      items: [{ quantity: 1, unitPrice: 100000, productSnapshot: { productName: 'RAM', shippingWeightGrams: 500,
        shippingLengthCm: 20, shippingWidthCm: 10, shippingHeightCm: 3 } }],
      shipment: { id: 'shipment-1', status: 'NOT_CREATED', attemptNumber: 1, externalId: null, adminAddressSnapshot: {
        receiverName: 'Tên đã chuẩn hóa', receiverPhone: '0911111111', addressFormat: 'CURRENT',
        provinceName: 'Tỉnh vận chuyển', districtName: null, wardName: 'Phường vận chuyển',
        addressDetail: 'Địa chỉ hãng', fullAddress: 'Địa chỉ hãng, Phường vận chuyển, Tỉnh vận chuyển', latitude: null, longitude: null,
      } },
    };
    prisma.order.findUnique.mockResolvedValue(order);
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      orderShipment: {
        findUnique: jest.fn()
          .mockResolvedValueOnce(order.shipment)
          .mockResolvedValueOnce({ ...order.shipment, status: 'CREATING' })
          .mockResolvedValueOnce({ ...order.shipment, status: 'ERROR', lastError: 'GHN timeout' })
          .mockResolvedValueOnce({ ...order.shipment, status: 'CREATING' }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }), update: jest.fn().mockResolvedValue({}),
      },
      orderShipmentAttempt: { create: jest.fn().mockResolvedValue({}) },
    };
    prisma.$transaction.mockImplementation((callback: (client: typeof tx) => Promise<unknown>) => callback(tx));
    prisma.orderShipment.updateMany.mockResolvedValue({ count: 1 });
    prisma.orderShipment.update.mockResolvedValue({});
    prisma.orderEvent.create.mockResolvedValue({});
    prisma.order.findUniqueOrThrow.mockResolvedValue({ id: 'order-1' });
    const carrierInputs: Array<{ clientOrderCode: string; receiverName: string; receiverPhone: string; address: string }> = [];
    logistics.createGhnShipment.mockImplementation(async (input: typeof carrierInputs[number]) => {
      carrierInputs.push(input);
      if (carrierInputs.length === 1) throw new Error('GHN timeout');
      return { orderCode: 'GHN-CODE-1', totalFee: 25000, environment: 'TEST', expectedDeliveryTime: null };
    });
    jest.spyOn(service as never, 'reserveOrderForShipment' as never).mockResolvedValue(undefined);

    await expect(service.createShipment('order-1', 'admin-1')).rejects.toThrow('GHN timeout');
    await service.createShipment('order-1', 'admin-1');

    expect(logistics.createGhnShipment).toHaveBeenCalledTimes(2);
    expect(carrierInputs.map((input) => input.clientOrderCode)).toEqual(['VNX-ORDER-1', 'VNX-ORDER-1']);
    expect(carrierInputs[0]).toEqual(expect.objectContaining({ receiverName: 'Tên đã chuẩn hóa', receiverPhone: '0911111111', address: 'Địa chỉ hãng' }));
    expect(prisma.orderShipment.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'shipment-1' } }));
    expect(prisma.orderShipment).not.toHaveProperty('create');
  });

  it('creates a new Ahamove shipment only after a failed shipment has been returned', async () => {
    const order = {
      id: 'order-1', orderCode: 'VNX-100', status: 'SHIPPING', shippingAddress: 'Số 1, TP.HCM',
      shippingLatitude: 10.8, shippingLongitude: 106.7, receiverName: 'Nguyễn An', receiverPhone: '0900000000',
      shippingServiceId: 'SGN-BIKE', payment: { method: 'COD' },
      items: [{ quantity: 1, unitPrice: 1000000, productSnapshot: { productName: 'Laptop', shippingWeightGrams: 1500, shippingLengthCm: 30, shippingWidthCm: 20, shippingHeightCm: 5 } }],
      shipment: { id: 'shipment-1', provider: 'AHAMOVE', serviceId: 'SGN-BIKE', environment: 'STAGING', status: 'COMPLETED', attemptNumber: 1,
        subStatus: 'RETURNED', deliveryStatus: 'FAILED', deliveryFailureComment: 'Khách không nghe máy',
        deliveryFailedAt: new Date(), externalId: 'OLD-TRIP', trackingUrl: 'https://old-tracking' },
    };
    prisma.order.findUnique.mockResolvedValue(order);
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      orderShipment: { findUnique: jest.fn().mockResolvedValue(order.shipment), update: jest.fn().mockResolvedValue({}) },
      orderShipmentAttempt: { create: jest.fn().mockResolvedValue({}) },
    };
    prisma.$transaction.mockImplementation((callback: (client: typeof tx) => Promise<unknown>) => callback(tx));
    prisma.orderShipment.updateMany.mockResolvedValue({ count: 1 });
    prisma.orderShipment.update.mockResolvedValue({});
    prisma.orderEvent.create.mockResolvedValue({});
    ahamove.findByTracking.mockResolvedValue([]);
    ahamove.create.mockResolvedValue({ orderId: 'NEW-TRIP', status: 'ASSIGNING', trackingUrl: 'https://new-tracking', fee: 25000 });
    prisma.order.findUniqueOrThrow.mockResolvedValue({ id: 'order-1' });

    await service.retryReturnedAhamoveShipment('order-1', 'admin-1');

    expect(ahamove.create).toHaveBeenCalledWith(expect.objectContaining({
      orderCode: 'VNX-100', trackingNumber: expect.stringMatching(/^VNX-100-R[A-F0-9]{8}$/),
      destination: expect.objectContaining({ name: 'Nguyễn An', address: 'Số 1, TP.HCM' }),
    }));
    expect(prisma.orderShipment.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      externalId: 'NEW-TRIP', status: 'ASSIGNING', subStatus: null, deliveryStatus: null,
    }) }));
    expect(prisma.orderEvent.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      type: 'SHIPMENT_REDELIVERY_CREATED', metadata: expect.objectContaining({ previousExternalId: 'OLD-TRIP', externalId: 'NEW-TRIP' }),
    }) }));
  });

  it('allows a replacement Ahamove shipment after auto-cancel for no driver acceptance', async () => {
    const order = {
      id: 'order-1', orderCode: 'VNX-100', status: 'SHIPPING', shippingAddress: 'Số 1, TP.HCM',
      shippingLatitude: null, shippingLongitude: null, receiverName: 'Nguyễn An', receiverPhone: '0900000000',
      shippingServiceId: 'SGN-BIKE', payment: { method: 'COD' },
      items: [{ quantity: 1, unitPrice: 1000000, productSnapshot: { productName: 'Laptop', shippingWeightGrams: 1500, shippingLengthCm: 30, shippingWidthCm: 20, shippingHeightCm: 5 } }],
      shipment: { id: 'shipment-1', provider: 'AHAMOVE', serviceId: 'SGN-BIKE', environment: 'STAGING', status: 'CANCELLED', attemptNumber: 1,
        subStatus: null, deliveryStatus: null, deliveryFailureComment: null, deliveryFailedAt: null, cancelByUser: null,
        cancelComment: 'Auto cancel, no driver accepted', externalId: '26KWNNYY', trackingUrl: null,
        adminAddressSnapshot: { fullAddress: 'Địa chỉ Admin đã rà soát', receiverName: 'Nguyễn An đã xác nhận', receiverPhone: '0911111111', latitude: 10.8, longitude: 106.7 } },
    };
    prisma.order.findUnique.mockResolvedValue(order);
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      orderShipment: { findUnique: jest.fn().mockResolvedValue(order.shipment), update: jest.fn().mockResolvedValue({}) },
      orderShipmentAttempt: { create: jest.fn().mockResolvedValue({}) },
    };
    prisma.$transaction.mockImplementation((callback: (client: typeof tx) => Promise<unknown>) => callback(tx));
    prisma.orderShipment.updateMany.mockResolvedValue({ count: 1 });
    prisma.orderShipment.update.mockResolvedValue({});
    prisma.orderEvent.create.mockResolvedValue({});
    ahamove.findByTracking.mockResolvedValue([]);
    ahamove.create.mockResolvedValue({ orderId: 'NEW-TRIP', status: 'ASSIGNING', trackingUrl: 'https://new-tracking', fee: 25000 });
    prisma.order.findUniqueOrThrow.mockResolvedValue({ id: 'order-1' });

    await service.retryReturnedAhamoveShipment('order-1', 'admin-1');

    expect(ahamove.create).toHaveBeenCalledWith(expect.objectContaining({
      orderCode: 'VNX-100',
      destination: expect.objectContaining({ address: 'Địa chỉ Admin đã rà soát', name: 'Nguyễn An đã xác nhận', mobile: '84911111111', lat: 10.8, lng: 106.7 }),
    }));
    expect(tx.orderShipment.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'shipment-1' }, data: expect.objectContaining({ attemptNumber: { increment: 1 }, status: 'REDELIVERY_CREATING' }),
    }));
    expect(prisma.orderEvent.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      message: expect.stringContaining('tự hủy vì không có tài xế nhận đơn'),
      metadata: expect.objectContaining({ reason: 'AUTO_CANCEL_NO_DRIVER', previousExternalId: '26KWNNYY' }),
    }) }));
  });

  it('allows a returned failed Ahamove order to be cancelled and releases its stock reservation', async () => {
    const reservation = { id: 'reservation-1', variantId: 'variant-1', warehouseId: 'warehouse-1', quantity: 2, releasedAt: null, consumedAt: null };
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'order-1' }]),
      order: {
        findUnique: jest.fn().mockResolvedValue({ id: 'order-1', orderCode: 'VNX-100', status: 'SHIPPING', receiverEmail: 'customer@example.com', payment: { method: 'COD', status: 'PENDING' },
          shipment: { provider: 'AHAMOVE', subStatus: 'RETURNED', deliveryStatus: 'FAILED' },
          items: [{ inventoryReservations: [reservation] }] }),
        update: jest.fn().mockResolvedValue({ id: 'order-1', status: 'CANCELLED' }),
      },
      inventory: { findUniqueOrThrow: jest.fn().mockResolvedValue({ quantity: 10, reservedQuantity: 2 }), updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      couponUsage: { findUnique: jest.fn().mockResolvedValue(null) },
      stockMovement: { create: jest.fn().mockResolvedValue({}) },
      orderInventoryReservation: { update: jest.fn().mockResolvedValue({}) },
      orderEvent: { create: jest.fn().mockResolvedValue({}) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    prisma.order.findUnique.mockResolvedValue({ status: 'SHIPPING' });
    prisma.$transaction.mockImplementation((callback: (transaction: unknown) => unknown) => callback(tx));

    await service.updateStatus('order-1', 'admin-1', { status: 'CANCELLED', cancelNote: 'Ahamove đã hoàn hàng về' } as never);

    expect(tx.inventory.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { variantId: 'variant-1', warehouseId: 'warehouse-1', reservedQuantity: { gte: 2 } },
      data: { reservedQuantity: { decrement: 2 } },
    }));
    expect(tx.orderInventoryReservation.update).toHaveBeenCalledWith({ where: { id: 'reservation-1' }, data: { releasedAt: expect.any(Date) } });
    expect(tx.stockMovement.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ type: 'RELEASE', quantity: 2 }) }));
    expect(confirmations.enqueueCancellation).toHaveBeenCalledWith(tx, 'order-1', 'customer@example.com');
    expect(confirmations.dispatchCancellationEmail).toHaveBeenCalledWith('order-1');
  });

  it('allows cancelling an auto-cancelled Ahamove order and releases its held stock', async () => {
    const reservation = { id: 'reservation-1', variantId: 'variant-1', warehouseId: 'warehouse-1', quantity: 1, releasedAt: null, consumedAt: null };
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'order-1' }]),
      order: {
        findUnique: jest.fn().mockResolvedValue({ id: 'order-1', orderCode: 'VNX-100', status: 'SHIPPING', payment: { method: 'COD', status: 'PENDING' },
          shipment: { provider: 'AHAMOVE', status: 'CANCELLED', cancelComment: 'Auto cancel, no driver accepted' },
          items: [{ inventoryReservations: [reservation] }] }),
        update: jest.fn().mockResolvedValue({ id: 'order-1', status: 'CANCELLED' }),
      },
      inventory: { findUniqueOrThrow: jest.fn().mockResolvedValue({ quantity: 10, reservedQuantity: 1 }), updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      couponUsage: { findUnique: jest.fn().mockResolvedValue(null) },
      stockMovement: { create: jest.fn().mockResolvedValue({}) },
      orderInventoryReservation: { update: jest.fn().mockResolvedValue({}) },
      orderEvent: { create: jest.fn().mockResolvedValue({}) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    prisma.order.findUnique.mockResolvedValue({ status: 'SHIPPING' });
    prisma.$transaction.mockImplementation((callback: (transaction: unknown) => unknown) => callback(tx));

    await service.updateStatus('order-1', 'admin-1', { status: 'CANCELLED', cancelNote: 'Ahamove không có tài xế nhận đơn' } as never);

    expect(tx.order.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'CANCELLED' }) }));
    expect(tx.inventory.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { reservedQuantity: { decrement: 1 } } }));
    expect(tx.orderInventoryReservation.update).toHaveBeenCalledWith({ where: { id: 'reservation-1' }, data: { releasedAt: expect.any(Date) } });
    expect(tx.stockMovement.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ type: 'RELEASE', quantity: 1 }) }));
  });
});

describe('OrderService order-specific on-request stock', () => {
  const prisma = {
    $transaction: jest.fn(),
  };
  const service = new OrderService(prisma as never, {} as never, {} as never, {} as never, {} as never, {} as never);

  it('imports and reserves received units for the selected order item without changing its stock mode', async () => {
    const item = {
      id: 'item-1', variantId: 'variant-1', quantity: 4,
      productSnapshot: { productName: 'RAM test', sku: 'RAM-1' },
      variant: { inventoryMode: 'ORDER_ON_REQUEST', sku: 'RAM-1', product: { name: 'RAM test' } },
      inventoryReservations: [{ id: 'reservation-1', quantity: 1, releasedAt: null, consumedAt: null, warehouseId: 'warehouse-1' }],
    };
    const tx = {
      $queryRaw: jest.fn()
        .mockResolvedValueOnce([{ id: 'order-1' }])
        .mockResolvedValueOnce([{ warehouse_id: 'warehouse-1', quantity: 5, reserved_quantity: 5 }])
        .mockResolvedValueOnce([{ quantity: 5, reserved_quantity: 5 }]),
      order: { findUnique: jest.fn().mockResolvedValue({ id: 'order-1', orderCode: 'VNX-1', status: 'CONFIRMED', shipment: null, items: [item] }) },
      inventory: { findFirst: jest.fn().mockResolvedValue({ warehouseId: 'warehouse-1' }), upsert: jest.fn(), update: jest.fn() },
      orderInventoryReservation: { findUnique: jest.fn().mockResolvedValue(item.inventoryReservations[0]), update: jest.fn() },
      stockMovement: { create: jest.fn() }, orderEvent: { create: jest.fn() }, auditLog: { create: jest.fn() },
    };
    prisma.$transaction.mockImplementation((callback: (client: typeof tx) => Promise<unknown>) => callback(tx));

    const result = await service.receiveOrderOnRequestStock('order-1', 'admin-1', 'item-1', 2);

    expect(result).toEqual(expect.objectContaining({ addedQuantity: 2, reservedForOrder: 3, orderedQuantity: 4, remainingForOrder: 1 }));
    expect(tx.inventory.update).toHaveBeenCalledWith(expect.objectContaining({ data: { quantity: { increment: 2 }, reservedQuantity: { increment: 2 } } }));
    expect(tx.orderInventoryReservation.update).toHaveBeenCalledWith({ where: { id: 'reservation-1' }, data: { quantity: { increment: 2 } } });
    expect(tx.stockMovement.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ type: 'IMPORT', referenceType: 'ORDER', referenceId: 'order-1', quantity: 2 }) }));
    expect(item.variant.inventoryMode).toBe('ORDER_ON_REQUEST');
    expect(tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ action: 'ORDER_STOCK_RECEIVED', resourceId: 'order-1' }) }));
  });

  it('does not allow shipment while an order-on-request item is not fully received', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      order: { findUnique: jest.fn().mockResolvedValue({ id: 'order-1', status: 'CONFIRMED', items: [{
        id: 'item-1', quantity: 2, inventoryReservations: [{ quantity: 1, releasedAt: null, consumedAt: null }],
        variant: { inventoryMode: 'ORDER_ON_REQUEST', product: { name: 'RAM test' } },
      }] }) },
    };
    prisma.$transaction.mockImplementation((callback: (client: typeof tx) => Promise<unknown>) => callback(tx));
    const reserveForShipment = (service as unknown as { reserveOrderForShipment: (orderId: string) => Promise<void> }).reserveOrderForShipment.bind(service);

    await expect(reserveForShipment('order-1')).rejects.toThrow('chưa được chuẩn bị đủ và giữ');
  });
});

describe('OrderService VNPay retry', () => {
  const prisma = {
    order: { findFirst: jest.fn(), findUnique: jest.fn() },
    productVariant: { findMany: jest.fn() },
  };
  const vnpay = { isConfigured: jest.fn(), createPaymentUrl: jest.fn() };
  const service = new OrderService(prisma as never, vnpay as never, {} as never, {} as never, {} as never, {} as never);

  beforeEach(() => jest.clearAllMocks());

  it('rejects retries for orders cancelled by a person instead of payment timeout', async () => {
    prisma.order.findFirst.mockResolvedValue({
      id: 'order-1', userId: 'customer-1', status: 'CANCELLED', cancelReason: 'CUSTOMER_CANCELLED',
      payment: { method: 'VNPAY', status: 'FAILED' }, items: [],
    });
    prisma.order.findUnique.mockResolvedValue(null);

    await expect(service.retryVnpayPayment('customer-1', 'order-1')).rejects.toThrow('không còn đủ điều kiện');
    expect(prisma.productVariant.findMany).not.toHaveBeenCalled();
  });

  it('creates a replacement payment order with current price and shipping quote, idempotently', async () => {
    prisma.order.findFirst.mockResolvedValue({
      id: 'order-1', userId: 'customer-1', orderCode: 'VNX-OLD', status: 'CANCELLED', cancelReason: 'SYSTEM_TIMEOUT',
      receiverName: 'Khách hàng', receiverPhone: '0900000000', receiverEmail: 'customer@example.com',
      shippingProvinceCode: '79', shippingWardCode: '760', shippingAddressDetail: 'Số 1 đường A',
      shippingProvider: 'GHN', shippingServiceId: null, shippingFee: 25000, shippingLatitude: null, shippingLongitude: null, note: null,
      payment: { method: 'VNPAY', status: 'FAILED' },
      items: [{ variantId: 'variant-1', quantity: 2 }],
    });
    prisma.order.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'retry-order', userId: 'customer-1', orderCode: 'VNX-NEW', totalAmount: 275000, status: 'PENDING',
        expiresAt: new Date(Date.now() + 10 * 60_000), payment: { id: 'payment-new', method: 'VNPAY', status: 'PENDING', createdAt: new Date() } });
    prisma.productVariant.findMany.mockResolvedValue([{ id: 'variant-1', price: 125000 }]);
    vnpay.isConfigured.mockResolvedValue(true);
    vnpay.createPaymentUrl.mockResolvedValue('https://sandbox.vnpayment.vn/retry');
    jest.spyOn(service, 'shippingOptions').mockResolvedValue({ options: [
      { provider: 'GHN', serviceId: null, name: 'GHN', fee: 25000, environment: 'SANDBOX' },
    ], unavailable: [] });
    const create = jest.spyOn(service, 'create').mockResolvedValue({ id: 'retry-order', paymentUrl: 'https://sandbox.vnpayment.vn/pay' } as never);

    await service.retryVnpayPayment('customer-1', 'order-1');
    const secondAttempt = await service.retryVnpayPayment('customer-1', 'order-1');

    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][1]).toEqual(expect.objectContaining({
      paymentMethod: 'VNPAY', expectedShippingFee: 25000,
      items: [{ variantId: 'variant-1', quantity: 2, expectedUnitPrice: 125000 }],
    }));
    expect(secondAttempt).toEqual(expect.objectContaining({ id: 'retry-order', paymentUrl: 'https://sandbox.vnpayment.vn/retry' }));
  });
});

describe('OrderService shipping-fee schema guard', () => {
  it('keeps reconciliation unavailable until the additive migration is applied', async () => {
    const prisma = { $queryRaw: jest.fn().mockResolvedValue([{ count: 0 }]) };
    const service = new OrderService(
      prisma as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );

    await expect(service.listShipmentFeeReconciliation({})).rejects.toThrow(
      'Cần áp dụng migration trước.',
    );
  });

  it('paginates reconciliation by order while returning every attempt for that order', async () => {
    const prisma = {
      $queryRaw: jest.fn()
        .mockResolvedValueOnce([{ count: 10 }])
        .mockResolvedValueOnce([
          { orderId: 'order-1', attemptNumber: 2 },
          { orderId: 'order-1', attemptNumber: 1 },
        ])
        .mockResolvedValueOnce([{ total: 1, orders: 1 }])
        .mockResolvedValueOnce([{
          orders: 1, ordersWithCarrierFees: 0, ordersMissingCarrierFees: 1,
          customerFeeTotal: 0, carrierFeeTotal: 0, differenceTotal: 0,
        }]),
    };
    const service = new OrderService(
      prisma as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );

    const result = await service.listShipmentFeeReconciliation({ page: '1', limit: '1' });

    expect(result.data).toHaveLength(2);
    expect(result.meta.total).toBe(1);
    expect(result.meta.totalPages).toBe(1);
  });
});
