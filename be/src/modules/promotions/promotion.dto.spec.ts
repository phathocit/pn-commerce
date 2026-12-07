import { couponSchema, productDiscountCampaignSchema, productDiscountSchema, updateCouponSchema, updateProductDiscountCampaignSchema } from './promotion.dto';

const base = {
  variantId: 'variant-1',
  discountType: 'PERCENTAGE' as const,
  discountValue: 10,
  scheduleType: 'DAILY_WINDOW' as const,
  startAt: '2026-10-26T17:00:00.000Z',
  endAt: '2026-10-28T17:00:00.000Z',
  dailyStartMinute: 9 * 60,
  dailyEndMinute: 21 * 60,
  status: 'ACTIVE' as const,
};

describe('productDiscountSchema', () => {
  it('accepts inclusive Vietnam calendar dates encoded as exclusive midnight boundaries', () => {
    expect(productDiscountSchema.safeParse(base).success).toBe(true);
  });

  it.each([0, 0.5, 99.5, 100])('rejects percentage %s outside whole 1–99 percent', (discountValue) => {
    expect(productDiscountSchema.safeParse({ ...base, discountValue }).success).toBe(false);
  });

  it.each([1, 999, 1_500, 10_001])('rejects fixed reduction %s that is not a positive 1,000 VND step', (discountValue) => {
    expect(productDiscountSchema.safeParse({ ...base, discountType: 'FIXED', discountValue }).success).toBe(false);
  });

  it('accepts a fixed reduction in a 1,000 VND step', () => {
    expect(productDiscountSchema.safeParse({ ...base, discountType: 'FIXED', discountValue: 1_000 }).success).toBe(true);
  });

  it('rejects dates that are not midnight in Vietnam or do not include a full day', () => {
    expect(productDiscountSchema.safeParse({ ...base, startAt: '2026-10-27T00:00:00.000Z' }).success).toBe(false);
    expect(productDiscountSchema.safeParse({ ...base, endAt: base.startAt }).success).toBe(false);
  });

  it('requires a non-empty daily time window with end after start', () => {
    expect(productDiscountSchema.safeParse({ ...base, dailyStartMinute: 12 * 60, dailyEndMinute: 12 * 60 }).success).toBe(false);
    expect(productDiscountSchema.safeParse({ ...base, dailyStartMinute: null }).success).toBe(false);
  });
});

describe('productDiscountCampaignSchema', () => {
  const campaign = {
    name: 'Sale linh kiện tháng 10',
    variantIds: ['variant-1', 'variant-2'],
    discountType: 'PERCENTAGE' as const,
    discountValue: 15,
    scheduleType: 'DATE_RANGE' as const,
    startAt: '2026-10-26T17:00:00.000Z',
    endAt: '2026-10-28T17:00:00.000Z',
    status: 'ACTIVE' as const,
  };

  it('accepts a valid campaign with multiple unique variants', () => {
    expect(productDiscountCampaignSchema.safeParse(campaign).success).toBe(true);
  });

  it('rejects duplicate variant IDs and campaigns exceeding the server limit', () => {
    expect(productDiscountCampaignSchema.safeParse({ ...campaign, variantIds: ['variant-1', 'variant-1'] }).success).toBe(false);
    expect(productDiscountCampaignSchema.safeParse({ ...campaign, variantIds: Array.from({ length: 501 }, (_, index) => `variant-${index}`) }).success).toBe(false);
  });

  it('requires a valid daily window when the schedule repeats each day', () => {
    expect(productDiscountCampaignSchema.safeParse({ ...campaign, scheduleType: 'DAILY_WINDOW', dailyStartMinute: 9 * 60, dailyEndMinute: 21 * 60 }).success).toBe(true);
    expect(productDiscountCampaignSchema.safeParse({ ...campaign, scheduleType: 'DAILY_WINDOW', dailyStartMinute: 21 * 60, dailyEndMinute: 9 * 60 }).success).toBe(false);
  });

  it('allows partial schedule updates; the service validates against stored schedule values', () => {
    expect(updateProductDiscountCampaignSchema.safeParse({ scheduleType: 'DAILY_WINDOW' }).success).toBe(true);
  });
});

describe('couponSchema', () => {
  const coupon = {
    code: 'PNTECH10',
    name: 'PNTECH 10',
    discountType: 'PERCENTAGE' as const,
    discountValue: 10,
    allowOnDiscountedProducts: false,
    startAt: '2026-11-25T00:00:00.000Z',
    endAt: '2026-11-26T00:00:00.000Z',
    status: 'ACTIVE' as const,
  };

  it('accepts PNTECH codes and rejects the former company prefix', () => {
    expect(couponSchema.safeParse(coupon).success).toBe(true);
    expect(couponSchema.safeParse({ ...coupon, code: 'XTECH1' }).success).toBe(false);
    expect(updateCouponSchema.safeParse({ code: 'XTECH1' }).success).toBe(false);
  });

  it('requires at least one suffix character after the new prefix', () => {
    expect(couponSchema.safeParse({ ...coupon, code: 'PNTECH' }).success).toBe(false);
  });
});
