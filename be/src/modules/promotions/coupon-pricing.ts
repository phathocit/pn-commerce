export type CouponLine = {
  subtotal: number;
  vatRate: number;
  discounted: boolean;
};

export function calculateCouponDiscount(
  coupon: { discountType: 'PERCENTAGE' | 'FIXED'; discountValue: number | string | { toString(): string }; maximumDiscountAmount?: number | string | { toString(): string } | null },
  lines: CouponLine[],
  allowOnDiscountedProducts: boolean,
) {
  const eligible = lines.map((line) => allowOnDiscountedProducts || !line.discounted);
  const eligibleSubtotal = lines.reduce((sum, line, index) => sum + (eligible[index] ? line.subtotal : 0), 0);
  const value = Number(coupon.discountValue);
  const maximum = coupon.maximumDiscountAmount == null ? Number.POSITIVE_INFINITY : Number(coupon.maximumDiscountAmount);
  const rawDiscount = coupon.discountType === 'PERCENTAGE'
    ? Math.round((eligibleSubtotal * value) / 100)
    : value;
  const discountAmount = Math.min(eligibleSubtotal, rawDiscount, maximum);
  const discountCents = Math.round(discountAmount * 100);
  const eligibleCents = Math.round(eligibleSubtotal * 100);
  const lastEligibleIndex = eligible.lastIndexOf(true);
  let remainingCents = discountCents;
  const allocations = lines.map((line, index) => {
    if (!eligible[index] || discountCents === 0) return 0;
    const lineCents = Math.round(line.subtotal * 100);
    const allocation = index === lastEligibleIndex
      ? remainingCents
      : Math.floor((discountCents * lineCents) / eligibleCents);
    remainingCents -= allocation;
    return allocation / 100;
  });
  const vatAmount = lines.reduce((sum, line, index) => sum + Math.round(((line.subtotal - allocations[index]) * line.vatRate) / 100), 0);
  return { eligibleSubtotal, discountAmount, allocations, vatAmount };
}
