import { createOrderSchema } from './create-order.dto';

const request = {
  idempotencyKey: '9e70a73c-7b64-4bc1-8344-2bc3f5d71f56',
  paymentMethod: 'COD',
  requiresShippingConfirmation: true,
  items: [{ variantId: 'variant-1', quantity: 1, expectedUnitPrice: 1000 }],
  receiverName: 'Nguyen An', receiverPhone: '0901234567', receiverEmail: 'an@example.com',
  shippingAddressFormat: 'CURRENT', shippingProvinceCode: '79', shippingWardCode: '760',
  shippingAddressDetail: 'So 1 duong A',
};

describe('createOrderSchema shipping confirmation request', () => {
  it('accepts a COD request without a carrier quote', () => {
    expect(createOrderSchema.safeParse(request).success).toBe(true);
  });

  it('rejects shipping confirmation requests for online payment', () => {
    const result = createOrderSchema.safeParse({ ...request, paymentMethod: 'VNPAY' });
    expect(result.success).toBe(false);
  });
});

describe('createOrderSchema invoice request', () => {
  it('accepts personal invoice details using checkout shipping information', () => {
    expect(createOrderSchema.safeParse({
      ...request,
      invoice: { buyerType: 'PERSONAL', usesShippingInfo: true },
    }).success).toBe(true);
  });

  it('requires company name, tax code, address, and invoice email for a business request', () => {
    const result = createOrderSchema.safeParse({
      ...request,
      invoice: { buyerType: 'BUSINESS', usesShippingInfo: false, name: 'Công ty A' },
    });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues.map((issue) => issue.path.join('.'))).toEqual(expect.arrayContaining([
      'invoice.taxCode', 'invoice.address', 'invoice.email',
    ]));
  });
});
