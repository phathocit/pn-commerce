import { OrderService } from './order.service';

jest.mock('../order-confirmation/order-confirmation.service', () => ({ OrderConfirmationService: class {} }));

describe('OrderService shipping confirmation', () => {
  it('uses legacy PC package dimensions saved on the shipment when a quote omits them', async () => {
    const order = {
      id: 'order-1', status: 'CONFIRMED', shippingProvider: 'MANUAL',
      shippingFulfillmentMode: 'PENDING_PROVIDER', requiresShippingConfirmation: false,
      receiverName: 'Nguyen An', subtotal: 600000, totalAmount: 635000,
      payment: { method: 'VNPAY' }, shipment: { externalId: null, adminAddressSnapshot: {
        pcBuildPackages: [{ pcBuildId: 'build-1', weightGrams: 12000, lengthCm: 50, widthCm: 25, heightCm: 45 }],
      } },
      pcBuildShippingPackages: null,
      items: [
        { quantity: 1, unitPrice: 100000, productSnapshot: { productName: 'CPU', pcBuild: { id: 'build-1', name: 'Office' } } },
        { quantity: 1, unitPrice: 500000, productSnapshot: { productName: 'Case', pcBuild: { id: 'build-1', name: 'Office' } } },
      ],
    };
    const prisma = { order: { findUnique: jest.fn().mockResolvedValue(order) } };
    const logistics = {
      adminSettings: jest.fn().mockResolvedValue({ ghn: { readyForRates: true, environment: 'TEST' } }),
      resolveCheckoutAddress: jest.fn().mockResolvedValue({ addressFormat: 'CURRENT', provinceName: 'Tỉnh mới', wardName: 'Phường mới' }),
      previewGhn: jest.fn().mockResolvedValue({ shippingFee: 20000, expectedDeliveryTime: null }),
    };
    const ahamove = { adminSettings: jest.fn().mockResolvedValue({ readyForBooking: false, environment: 'TEST' }) };
    const service = new OrderService(prisma as never, {} as never, logistics as never, ahamove as never, {} as never, {} as never);

    const result = await service.quoteShippingConfirmationOptions('order-1', {
      receiverPhone: '0911111111', shippingAddressFormat: 'CURRENT', shippingProvinceCode: '79',
      shippingProvince: 'Tỉnh mới', shippingWardCode: '760', shippingWard: 'Phường mới',
      shippingAddressDetail: 'Số nhà mới',
    } as never);

    expect(result.options).toEqual([expect.objectContaining({ provider: 'GHN', fee: 20000 })]);
    expect(logistics.previewGhn).toHaveBeenNthCalledWith(1, expect.objectContaining({
      items: [{ name: 'Bộ PC Office', quantity: 1, price: 600000, weight: 12000, length: 50, width: 25, height: 45 }],
    }));
  });

  it('quotes GHN and only the supported Ahamove services from one confirmed address', async () => {
    const pendingOrder = {
      id: 'order-1', status: 'PENDING', requiresShippingConfirmation: true, receiverName: 'Nguyen An', subtotal: 100000,
      payment: { method: 'COD' }, items: [{ quantity: 1, unitPrice: 100000, productSnapshot: {
        productName: 'RAM', shippingWeightGrams: 500, shippingLengthCm: 20, shippingWidthCm: 10, shippingHeightCm: 3,
      } }],
    };
    const prisma = { order: { findUnique: jest.fn().mockResolvedValue(pendingOrder) } };
    const logistics = {
      adminSettings: jest.fn().mockResolvedValue({ ghn: { readyForRates: true, environment: 'TEST' } }),
      resolveCheckoutAddress: jest.fn().mockResolvedValue({ addressFormat: 'CURRENT', provinceName: 'Tỉnh mới', wardName: 'Phường mới' }),
      previewGhn: jest.fn().mockResolvedValue({ shippingFee: 20000, expectedDeliveryTime: null }),
    };
    const ahamove = {
      adminSettings: jest.fn().mockResolvedValue({ readyForBooking: true, environment: 'TEST' }),
      services: jest.fn().mockResolvedValue([
        { id: 'SGN-INSTANT', name: 'Siêu Tốc' },
        { id: 'SGN-FAST', name: 'Nhanh' },
        { id: 'SGN-TRUCK-320', name: 'Xe tải 320kg' },
        { id: 'SGN-AI', name: 'Mua Hộ với AI' },
        { id: 'SGN-TRUCK-750', name: 'Xe tải 750KG (2.17 x 1.6m)' },
        { id: 'SGN-CHEAP', name: 'Siêu Rẻ' },
      ]),
      estimate: jest.fn().mockResolvedValue({ fee: 25000 }),
    };
    const service = new OrderService(prisma as never, {} as never, logistics as never, ahamove as never, {} as never, {} as never);

    const result = await service.quoteShippingConfirmationOptions('order-1', {
      receiverPhone: '0911111111', shippingAddressFormat: 'CURRENT', shippingProvinceCode: '79',
      shippingProvince: 'Tỉnh mới', shippingWardCode: '760', shippingWard: 'Phường mới',
      shippingAddressDetail: 'Số nhà mới', destinationLatitude: 10.8, destinationLongitude: 106.7,
    } as never);

    expect(result.options).toEqual(expect.arrayContaining([
      expect.objectContaining({ provider: 'GHN', fee: 20000, name: 'Giao Hàng Nhanh' }),
      expect.objectContaining({ provider: 'AHAMOVE', serviceId: 'SGN-INSTANT', fee: 25000, name: 'Siêu Tốc' }),
      expect.objectContaining({ provider: 'AHAMOVE', serviceId: 'SGN-FAST', fee: 25000, name: 'Nhanh' }),
      expect.objectContaining({ provider: 'AHAMOVE', serviceId: 'SGN-TRUCK-320', fee: 25000, name: 'Xe tải 320kg' }),
    ]));
    expect(result.options.filter((option) => option.provider === 'AHAMOVE')).toHaveLength(3);
    expect(logistics.resolveCheckoutAddress).toHaveBeenCalledTimes(1);
    expect(ahamove.services).toHaveBeenCalledTimes(1);
  });

  it('shows missing VietMap coordinate reasons only for supported Ahamove services', async () => {
    const pendingOrder = {
      id: 'order-1', status: 'PENDING', requiresShippingConfirmation: true, receiverName: 'Nguyen An', subtotal: 100000,
      payment: { method: 'COD' }, items: [{ quantity: 1, unitPrice: 100000, productSnapshot: {
        productName: 'RAM', shippingWeightGrams: 500, shippingLengthCm: 20, shippingWidthCm: 10, shippingHeightCm: 3,
      } }],
    };
    const prisma = { order: { findUnique: jest.fn().mockResolvedValue(pendingOrder) } };
    const logistics = {
      adminSettings: jest.fn().mockResolvedValue({ ghn: { readyForRates: false } }),
      resolveCheckoutAddress: jest.fn(), previewGhn: jest.fn(),
    };
    const ahamove = {
      adminSettings: jest.fn().mockResolvedValue({ readyForBooking: true, environment: 'TEST' }),
      services: jest.fn().mockResolvedValue([
        { id: 'SGN-INSTANT', name: 'Siêu Tốc' },
        { id: 'SGN-FAST', name: 'Nhanh' },
        { id: 'SGN-TRUCK-320', name: 'Xe tải 320kg' },
        { id: 'SGN-AI', name: 'Mua Hộ với AI' },
        { id: 'SGN-TRUCK', name: 'Xe tải' },
        { id: 'SGN-TRUCK-750', name: 'Xe tải 750KG (2.17 x 1.6m)' },
        { id: 'SGN-CHEAP', name: 'Siêu Rẻ' },
      ]),
      estimate: jest.fn(),
    };
    const service = new OrderService(prisma as never, {} as never, logistics as never, ahamove as never, {} as never, {} as never);

    const result = await service.quoteShippingConfirmationOptions('order-1', {
      receiverPhone: '0911111111', shippingAddressFormat: 'CURRENT', shippingProvinceCode: '79',
      shippingProvince: 'Tỉnh mới', shippingWardCode: '760', shippingWard: 'Phường mới', shippingAddressDetail: 'Số nhà mới',
    } as never);

    expect(result.unavailable.filter((message) => message.startsWith('Ahamove'))).toEqual([
      'Ahamove Siêu Tốc: Chọn lại địa chỉ từ VietMap để có tọa độ chính xác cho Ahamove.',
      'Ahamove Nhanh: Chọn lại địa chỉ từ VietMap để có tọa độ chính xác cho Ahamove.',
      'Ahamove Xe tải 320kg: Chọn lại địa chỉ từ VietMap để có tọa độ chính xác cho Ahamove.',
    ]);
    expect(ahamove.estimate).not.toHaveBeenCalled();
  });

  it('compares carriers for a confirmed fallback-fee order without treating its fee as the carrier quote', async () => {
    const order = {
      id: 'order-1', status: 'CONFIRMED', shippingProvider: 'MANUAL', shippingFulfillmentMode: 'PENDING_PROVIDER', requiresShippingConfirmation: false,
      receiverName: 'Nguyen An', subtotal: 100000, totalAmount: 135000,
      payment: { method: 'VNPAY' }, shipment: { externalId: null },
      items: [{ quantity: 1, unitPrice: 100000, productSnapshot: {
        productName: 'RAM', shippingWeightGrams: 500, shippingLengthCm: 20, shippingWidthCm: 10, shippingHeightCm: 3,
      } }],
    };
    const prisma = { order: { findUnique: jest.fn().mockResolvedValue(order) } };
    const logistics = {
      adminSettings: jest.fn().mockResolvedValue({ ghn: { readyForRates: true, environment: 'TEST' } }),
      resolveCheckoutAddress: jest.fn().mockResolvedValue({ addressFormat: 'CURRENT', provinceName: 'Tỉnh mới', wardName: 'Phường mới' }),
      previewGhn: jest.fn().mockResolvedValue({ shippingFee: 20000, expectedDeliveryTime: null }),
    };
    const ahamove = {
      adminSettings: jest.fn().mockResolvedValue({ readyForBooking: false, environment: 'TEST' }),
    };
    const service = new OrderService(prisma as never, {} as never, logistics as never, ahamove as never, {} as never, {} as never);

    const result = await service.quoteShippingConfirmationOptions('order-1', {
      receiverPhone: '0911111111', shippingAddressFormat: 'CURRENT', shippingProvinceCode: '79',
      shippingProvince: 'Tỉnh mới', shippingWardCode: '760', shippingWard: 'Phường mới',
      shippingAddressDetail: 'Số nhà mới',
    } as never);

    expect(result.options).toEqual([expect.objectContaining({ provider: 'GHN', fee: 20000 })]);
    expect(result.unavailable).toEqual([expect.stringContaining('Ahamove: Ahamove chưa sẵn sàng báo phí.')]);
    expect(logistics.previewGhn).toHaveBeenNthCalledWith(2, expect.objectContaining({ paymentMethod: 'VNPAY', codAmount: 0 }));
  });

  it('uses current variant package dimensions when the order snapshot was created before they were entered', async () => {
    const order = {
      id: 'order-1', status: 'PENDING', requiresShippingConfirmation: true, receiverName: 'Nguyen An', subtotal: 100000,
      payment: { method: 'COD' }, items: [{ quantity: 1, unitPrice: 100000,
        productSnapshot: { productName: 'RAM', shippingWeightGrams: null, shippingLengthCm: null, shippingWidthCm: null, shippingHeightCm: null },
        variant: { shippingWeightGrams: 50, shippingLengthCm: 15, shippingWidthCm: 3, shippingHeightCm: 1 },
      }],
    };
    const prisma = { order: { findUnique: jest.fn().mockResolvedValue(order) } };
    const logistics = {
      adminSettings: jest.fn().mockResolvedValue({ ghn: { readyForRates: true, environment: 'TEST' } }),
      resolveCheckoutAddress: jest.fn().mockResolvedValue({ addressFormat: 'CURRENT', provinceName: 'Tỉnh mới', wardName: 'Phường mới' }),
      previewGhn: jest.fn().mockResolvedValue({ shippingFee: 20000, expectedDeliveryTime: null }),
    };
    const service = new OrderService(prisma as never, {} as never, logistics as never, {} as never, {} as never, {} as never);

    await service.quoteShippingConfirmation('order-1', {
      receiverPhone: '0911111111', shippingAddressFormat: 'CURRENT', shippingProvinceCode: '79',
      shippingProvince: 'Tỉnh mới', shippingWardCode: '760', shippingWard: 'Phường mới',
      shippingAddressDetail: 'Số nhà mới', shippingProvider: 'GHN',
    });

    expect(logistics.previewGhn).toHaveBeenCalledWith(expect.objectContaining({
      items: [expect.objectContaining({ name: 'RAM', weight: 50, length: 15, width: 3, height: 1 })],
    }));
  });

  it('updates COD total and prepares a shipment without confirming the order', async () => {
    const pendingOrder = {
      id: 'order-1', orderCode: 'VNX-1', status: 'PENDING', requiresShippingConfirmation: true,
      receiverPhone: '0900000000', receiverName: 'Nguyen An', receiverEmail: 'an@example.com',
      shippingAddress: 'Old address', shippingProvince: 'Tỉnh cũ', shippingWard: 'Phường cũ',
      shippingAddressDetail: 'Số cũ', shippingDistrict: null, subtotal: 100000, shippingFee: 0,
      totalAmount: 100000, shippingProvider: null, shippingServiceId: null, shippingEnvironment: null,
      shippingLatitude: 10.8, shippingLongitude: 106.7, payment: { method: 'COD' }, shipment: null,
      items: [{ quantity: 1, unitPrice: 100000, productSnapshot: { productName: 'RAM', shippingWeightGrams: 500, shippingLengthCm: 20, shippingWidthCm: 10, shippingHeightCm: 3 } }],
    };
    const updatedOrder = { ...pendingOrder, receiverPhone: '0911111111', shippingFee: 20000, totalAmount: 120000,
      shippingProvider: 'GHN', requiresShippingConfirmation: false };
    const tx = {
      $queryRaw: jest.fn(), $executeRaw: jest.fn().mockResolvedValue(1), order: { findUnique: jest.fn().mockResolvedValue(pendingOrder), update: jest.fn().mockResolvedValue(updatedOrder), findUniqueOrThrow: jest.fn().mockResolvedValue(updatedOrder) },
      payment: { update: jest.fn() }, orderShipment: { create: jest.fn().mockResolvedValue({ id: 'shipment-1' }) }, orderEvent: { create: jest.fn() }, auditLog: { create: jest.fn() },
    };
    const prisma = { $queryRaw: jest.fn().mockResolvedValue([{ count: 10 }]), order: { findUnique: jest.fn().mockResolvedValue(pendingOrder) }, $transaction: jest.fn((callback: (client: typeof tx) => unknown) => callback(tx)) };
    const logistics = {
      adminSettings: jest.fn().mockResolvedValue({ ghn: { readyForRates: true, environment: 'TEST' } }),
      resolveCheckoutAddress: jest.fn().mockResolvedValue({ addressFormat: 'CURRENT', provinceName: 'Tỉnh mới', wardName: 'Phường mới', districtName: null }),
      previewGhn: jest.fn().mockResolvedValue({ shippingFee: 20000, expectedDeliveryTime: '1-2 ngày' }),
    };
    const service = new OrderService(prisma as never, {} as never, logistics as never, {} as never, {} as never, {} as never);

    await service.confirmShipping('order-1', 'admin-1', {
      receiverPhone: '0911111111', shippingAddressFormat: 'CURRENT', shippingProvinceCode: '79',
      shippingProvince: 'Tỉnh mới', shippingWardCode: '760', shippingWard: 'Phường mới',
      shippingAddressDetail: 'Số nhà mới', shippingProvider: 'GHN', shippingFee: 20000,
    });

    expect(logistics.previewGhn).toHaveBeenCalledTimes(2);
    expect(logistics.previewGhn).toHaveBeenCalledWith(expect.objectContaining({
      provinceName: 'Tỉnh mới', wardName: 'Phường mới', receiverPhone: '0911111111', subtotal: 100000,
      items: [expect.objectContaining({ name: 'RAM', quantity: 1, price: 100000, weight: 500, length: 20, width: 10, height: 3 })],
    }));
    expect(tx.order.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      totalAmount: 120000, shippingFee: 20000, shippingProvider: 'GHN', requiresShippingConfirmation: false,
    }) }));
    expect(tx.payment.update).toHaveBeenCalledWith({ where: { orderId: 'order-1' }, data: { amount: 120000 } });
    expect(tx.orderShipment.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ provider: 'GHN', status: 'NOT_CREATED' }) }));
    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
    expect(tx.order.update.mock.calls[0][0].data).not.toHaveProperty('status');
  });

  it('does not update the order if GHN cannot quote the confirmed address', async () => {
    const pendingOrder = {
      id: 'order-1', status: 'PENDING', requiresShippingConfirmation: true, receiverName: 'Nguyen An', subtotal: 100000,
      payment: { method: 'COD' }, items: [{ quantity: 1, unitPrice: 100000, productSnapshot: {
        productName: 'RAM', shippingWeightGrams: 500, shippingLengthCm: 20, shippingWidthCm: 10, shippingHeightCm: 3,
      } }],
    };
    const prisma = { order: { findUnique: jest.fn().mockResolvedValue(pendingOrder) }, $transaction: jest.fn() };
    const logistics = {
      adminSettings: jest.fn().mockResolvedValue({ ghn: { readyForRates: true, environment: 'TEST' } }),
      resolveCheckoutAddress: jest.fn().mockResolvedValue({ addressFormat: 'CURRENT', provinceName: 'Tỉnh mới', wardName: 'Phường mới' }),
      previewGhn: jest.fn().mockRejectedValue(new Error('GHN không hỗ trợ địa chỉ này.')),
    };
    const service = new OrderService(prisma as never, {} as never, logistics as never, {} as never, {} as never, {} as never);

    await expect(service.quoteShippingConfirmation('order-1', {
      receiverPhone: '0911111111', shippingAddressFormat: 'CURRENT', shippingProvinceCode: '79',
      shippingProvince: 'Tỉnh mới', shippingWardCode: '760', shippingWard: 'Phường mới',
      shippingAddressDetail: 'Số nhà mới', shippingProvider: 'GHN',
    })).rejects.toThrow('GHN không hỗ trợ địa chỉ này.');
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects a stale fee if the carrier quote changes before save', async () => {
    const pendingOrder = {
      id: 'order-1', status: 'PENDING', requiresShippingConfirmation: true, receiverName: 'Nguyen An', subtotal: 100000,
      payment: { method: 'COD' }, items: [{ quantity: 1, unitPrice: 100000, productSnapshot: {
        productName: 'RAM', shippingWeightGrams: 500, shippingLengthCm: 20, shippingWidthCm: 10, shippingHeightCm: 3,
      } }],
    };
    const prisma = { order: { findUnique: jest.fn().mockResolvedValue(pendingOrder) }, $transaction: jest.fn() };
    const logistics = {
      adminSettings: jest.fn().mockResolvedValue({ ghn: { readyForRates: true, environment: 'TEST' } }),
      resolveCheckoutAddress: jest.fn().mockResolvedValue({ addressFormat: 'CURRENT', provinceName: 'Tỉnh mới', wardName: 'Phường mới' }),
      previewGhn: jest.fn().mockResolvedValue({ shippingFee: 25000, expectedDeliveryTime: null }),
    };
    const service = new OrderService(prisma as never, {} as never, logistics as never, {} as never, {} as never, {} as never);

    await expect(service.confirmShipping('order-1', 'admin-1', {
      receiverPhone: '0911111111', shippingAddressFormat: 'CURRENT', shippingProvinceCode: '79',
      shippingProvince: 'Tỉnh mới', shippingWardCode: '760', shippingWard: 'Phường mới',
      shippingAddressDetail: 'Số nhà mới', shippingProvider: 'GHN', shippingFee: 20000,
    })).rejects.toThrow('Phí giao hàng đã thay đổi. Hãy tính lại phí trước khi lưu.');
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
