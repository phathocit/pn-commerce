import { reconcileShipmentFeeSchema } from './shipment-fee-reconciliation.dto';

describe('reconcileShipmentFeeSchema', () => {
  it('accepts a non-negative integer fee with a traceable note', () => {
    expect(
      reconcileShipmentFeeSchema.safeParse({
        attemptNumber: 2,
        finalFee: 85500,
        note: 'Bảng kê GHN 21/10',
      }).success,
    ).toBe(true);
  });

  it.each([
    { attemptNumber: 0, finalFee: 1000, note: 'Bảng kê' },
    { attemptNumber: 1, finalFee: -1, note: 'Bảng kê' },
    { attemptNumber: 1, finalFee: 1000.5, note: 'Bảng kê' },
    { attemptNumber: 1, finalFee: 1000, note: ' ' },
  ])('rejects invalid reconciliation input: %j', (input) => {
    expect(reconcileShipmentFeeSchema.safeParse(input).success).toBe(false);
  });
});
