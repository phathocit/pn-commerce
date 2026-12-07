import { updateManualShipmentSchema } from './manual-shipment.dto';

describe('manual shipment update validation', () => {
  it('requires a reason when marking delivery failed or cancelled', () => {
    expect(updateManualShipmentSchema.safeParse({ status: 'FAILED' }).success).toBe(false);
    expect(updateManualShipmentSchema.safeParse({ status: 'CANCELLED', note: 'Khách không nhận hàng' }).success).toBe(true);
  });
});
