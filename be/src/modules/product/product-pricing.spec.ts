import { CouponDiscountType } from 'src/../generated/prisma/client';
import { calculateSalePrice, compareDiscountDepth, getDiscountEndsAt, getEffectivePrice } from './product-pricing';

describe('product pricing', () => {
  it('calculates fixed and percentage discounts in whole VND', () => {
    expect(calculateSalePrice(100_000, CouponDiscountType.FIXED, 15_000)).toBe(85_000);
    expect(calculateSalePrice(100_000, CouponDiscountType.PERCENTAGE, 12.5)).toBe(87_500);
  });

  it('does not allow a sale price of zero or above the regular price', () => {
    expect(calculateSalePrice(100_000, CouponDiscountType.FIXED, 100_000)).toBeNull();
    expect(calculateSalePrice(100_000, CouponDiscountType.PERCENTAGE, 100)).toBeNull();
  });

  it('uses the stored sale price when present and otherwise the regular price', () => {
    expect(getEffectivePrice({ price: '100000', salePrice: '85000' })).toBe(85_000);
    expect(getEffectivePrice({ price: '100000', salePrice: null })).toBe(100_000);
  });

  it('applies scheduled discounts only inside their active window', () => {
    const now = new Date('2026-10-27T12:00:00.000Z');
    const active = { discountType: CouponDiscountType.PERCENTAGE, discountValue: 10, startAt: '2026-10-27T11:00:00.000Z', endAt: '2026-10-27T13:00:00.000Z', status: 'ACTIVE' };
    expect(getEffectivePrice({ price: 100_000, discounts: [active] }, now)).toBe(90_000);
    expect(getEffectivePrice({ price: 100_000, discounts: [{ ...active, startAt: '2026-10-27T13:00:00.000Z' }] }, now)).toBe(100_000);
    expect(getEffectivePrice({ price: 100_000, discounts: [{ ...active, endAt: '2026-10-27T12:00:00.000Z' }] }, now)).toBe(100_000);
    expect(getEffectivePrice({ price: 100_000, discounts: [{ ...active, status: 'INACTIVE' }] }, now)).toBe(100_000);
  });

  it('does not fall back to a legacy sale price after scheduled discounts expire', () => {
    expect(getEffectivePrice({ price: 100_000, salePrice: 80_000, discounts: [] })).toBe(100_000);
  });

  it('applies a daily window using Vietnam local time and exposes its next end', () => {
    const discount = {
      status: 'ACTIVE', scheduleType: 'DAILY_WINDOW' as const,
      startAt: '2026-10-26T17:00:00.000Z', endAt: '2026-10-28T16:59:59.999Z',
      dailyStartMinute: 9 * 60, dailyEndMinute: 10 * 60,
      discountType: CouponDiscountType.PERCENTAGE, discountValue: 10,
    };
    const activeAt = new Date('2026-10-27T02:30:00.000Z'); // 09:30 in Vietnam
    const inactiveAt = new Date('2026-10-27T03:00:00.000Z'); // 10:00 in Vietnam
    expect(getEffectivePrice({ price: 100_000, discounts: [discount] }, activeAt)).toBe(90_000);
    expect(getEffectivePrice({ price: 100_000, discounts: [discount] }, inactiveAt)).toBe(100_000);
    expect(getDiscountEndsAt(discount, activeAt)).toBe('2026-10-27T03:00:00.000Z');
  });

  it('fails closed for unbounded or malformed daily promotions', () => {
    const now = new Date('2026-10-27T02:30:00.000Z');
    const base = {
      status: 'ACTIVE', scheduleType: 'DAILY_WINDOW' as const,
      startAt: '2026-10-26T17:00:00.000Z',
      dailyStartMinute: 9 * 60, dailyEndMinute: 10 * 60,
      discountType: CouponDiscountType.PERCENTAGE, discountValue: 10,
    };
    expect(getEffectivePrice({ price: 100_000, discounts: [{ ...base, endAt: null }] }, now)).toBe(100_000);
    expect(getEffectivePrice({ price: 100_000, discounts: [{ ...base, endAt: '2026-10-28T17:00:00.000Z', dailyEndMinute: 1_440 }] }, now)).toBe(100_000);
    expect(getEffectivePrice({ price: 100_000, discounts: [{ ...base, endAt: '2026-10-28T17:00:00.000Z', dailyStartMinute: 10 * 60 }] }, now)).toBe(100_000);
    expect(getEffectivePrice({ price: 100_000, discounts: [{ ...base, startAt: 'invalid', endAt: '2026-10-28T17:00:00.000Z' }] }, now)).toBe(100_000);
    expect(getEffectivePrice({ price: 100_000, discounts: [{ ...base, endAt: 'invalid' }] }, now)).toBe(100_000);
  });

  it('ranks percentage-equivalent discount depth before absolute savings', () => {
    expect(compareDiscountDepth(
      { price: 1_000_000, salePrice: 700_000 },
      { price: 1_000_000, salePrice: 800_000 },
    )).toBeLessThan(0);
    expect(compareDiscountDepth(
      { price: 500_000, salePrice: 450_000 },
      { price: 1_000_000, salePrice: 900_000 },
    )).toBeGreaterThan(0);
  });
});
