import { ConflictException } from '@nestjs/common';
jest.mock('../order-confirmation/order-confirmation.service', () => ({ OrderConfirmationService: class {} }));

import { OrderService } from './order.service';

describe('OrderService manual shipment status', () => {
  const shipment = { id: 'shipment-1', provider: 'MANUAL', manualStatus: 'CREATED', providerName: 'Nhà xe', manualTrackingCode: null, manualTrackingUrl: null, manualShippingFee: null, manualNote: null };
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    order: { findUnique: jest.fn(), findUniqueOrThrow: jest.fn() },
    orderShipment: { update: jest.fn() },
    orderEvent: { create: jest.fn() },
    auditLog: { create: jest.fn() },
  };
  const prisma = { $transaction: jest.fn((callback: (client: typeof tx) => Promise<unknown>) => callback(tx)) };
  const service = new OrderService(prisma as never, {} as never, {} as never, {} as never, {} as never, {} as never);

  beforeEach(() => {
    jest.clearAllMocks();
    tx.order.findUnique.mockResolvedValue({ id: 'order-1', orderCode: 'VNX-1', shippingFulfillmentMode: 'MANUAL_EXTERNAL', shipment });
    tx.order.findUniqueOrThrow.mockResolvedValue({ id: 'order-1' });
  });

  it('rejects skipping directly from created to delivered', async () => {
    await expect(service.updateManualShipment('order-1', 'admin-1', { status: 'DELIVERED' })).rejects.toBeInstanceOf(ConflictException);
    expect(tx.orderShipment.update).not.toHaveBeenCalled();
  });

  it('records the permitted transition to in transit', async () => {
    await service.updateManualShipment('order-1', 'admin-1', { status: 'IN_TRANSIT' });
    expect(tx.orderShipment.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ manualStatus: 'IN_TRANSIT' }) }));
    expect(tx.orderEvent.create).toHaveBeenCalled();
    expect(tx.auditLog.create).toHaveBeenCalled();
  });
});

describe('OrderService manual fulfillment', () => {
  it('archives a failed carrier attempt and creates manual delivery without calling a carrier', async () => {
    const failedShipment = { id: 'shipment-1', orderId: 'order-1', attemptNumber: 1, provider: 'GHN', serviceId: null,
      environment: 'PRODUCTION', status: 'ERROR', subStatus: null, deliveryStatus: null, deliveryFailureComment: null,
      deliveryFailedAt: null, cancelByUser: null, cancelComment: null, externalId: null, trackingUrl: null, shippingFee: null,
      providerName: null, manualNote: null, manualStatus: null, manualTrackingCode: null, manualTrackingUrl: null,
      manualShippingFee: null, adminAddressSnapshot: null, lastSyncedAt: null, lastError: 'Carrier timeout', createdAt: new Date() };
    const order = { id: 'order-1', orderCode: 'VNX-1', status: 'CONFIRMED', shippingProvider: 'GHN',
      shippingFulfillmentMode: 'INTEGRATED', shippingFee: 30000, totalAmount: 100000, shipment: failedShipment };
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      order: { findUnique: jest.fn().mockResolvedValue(order), update: jest.fn().mockResolvedValue({ ...order, status: 'SHIPPING' }), findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 'order-1' }) },
      orderShipment: { update: jest.fn().mockResolvedValue({}) },
      orderShipmentAttempt: { create: jest.fn().mockResolvedValue({}) },
      orderEvent: { create: jest.fn().mockResolvedValue({}) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    const db = { $queryRaw: jest.fn().mockResolvedValue([{ count: 0 }]), $transaction: jest.fn((callback: (client: typeof tx) => Promise<unknown>) => callback(tx)) };
    const logistics = { createGhnShipment: jest.fn() };
    const ahamove = { create: jest.fn() };
    const manualService = new OrderService(db as never, {} as never, logistics as never, ahamove as never, {} as never, {} as never);
    jest.spyOn(manualService as never, 'reserveOrderForShipment' as never).mockResolvedValue(undefined);

    await manualService.createManualShipment('order-1', 'admin-1', { providerName: 'Nhà xe ABC', trackingCode: 'ABC-100', shippingFee: 25000 });

    expect(tx.orderShipmentAttempt.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ attemptNumber: 1, provider: 'GHN', lastError: 'Carrier timeout' }) }));
    expect(tx.orderShipment.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ provider: 'MANUAL', attemptNumber: 2, manualStatus: 'CREATED', manualTrackingCode: 'ABC-100' }) }));
    expect(tx.order.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ shippingFulfillmentMode: 'MANUAL_EXTERNAL', shippingProvider: 'MANUAL', status: 'SHIPPING' }) }));
    expect(tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ after: expect.objectContaining({ customerShippingFee: 30000 }) }) }));
    expect(logistics.createGhnShipment).not.toHaveBeenCalled();
    expect(ahamove.create).not.toHaveBeenCalled();
  });
});
