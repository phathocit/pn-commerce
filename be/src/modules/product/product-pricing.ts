import { CouponDiscountType } from 'src/../generated/prisma/client';

export function calculateSalePrice(
  price: number | string | { toString(): string } | null | undefined,
  discountType?: CouponDiscountType | null,
  discountValue?: number | string | { toString(): string } | null,
) {
  const basePrice = Number(price);
  const value = Number(discountValue);
  if (!Number.isFinite(basePrice) || basePrice <= 0 || !discountType || !Number.isFinite(value) || value <= 0) {
    return null;
  }

  const discountAmount = discountType === CouponDiscountType.PERCENTAGE
    ? Math.round((basePrice * value) / 100)
    : Math.round(value);
  const salePrice = Math.round(basePrice - discountAmount);
  return salePrice > 0 && salePrice < basePrice ? salePrice : null;
}

export function getEffectivePrice(variant: {
  price: number | string | { toString(): string } | null;
  salePrice?: number | string | { toString(): string } | null;
  discounts?: Array<{
    discountType: CouponDiscountType;
    discountValue: number | string | { toString(): string };
    startAt: Date | string;
    endAt?: Date | string | null;
    status: string;
    scheduleType?: 'DATE_RANGE' | 'DAILY_WINDOW';
    dailyStartMinute?: number | null;
    dailyEndMinute?: number | null;
  }>;
}, now = new Date()) {
  if (variant.price == null) return null;
  const price = Number(variant.price);
  if (!Number.isFinite(price)) return null;

  if (variant.discounts !== undefined) {
    const active = getActiveDiscount(variant.discounts, now);
    return active ? calculateSalePrice(price, active.discountType, active.discountValue) ?? price : price;
  }

  // Legacy fallback remains for callers outside scheduled price resolution.
  return variant.salePrice != null ? Number(variant.salePrice) : price;
}

export function getActiveDiscount<T extends {
  status: string;
  startAt: Date | string;
  endAt?: Date | string | null;
  scheduleType?: 'DATE_RANGE' | 'DAILY_WINDOW';
  dailyStartMinute?: number | null;
  dailyEndMinute?: number | null;
}>(discounts: T[] = [], now = new Date()) {
  return discounts.filter((discount) => isDiscountActive(discount, now))
    .sort((a, b) => new Date(b.startAt).getTime() - new Date(a.startAt).getTime())[0] ?? null;
}

export function isDiscountActive(discount: {
  status: string;
  startAt: Date | string;
  endAt?: Date | string | null;
  scheduleType?: 'DATE_RANGE' | 'DAILY_WINDOW';
  dailyStartMinute?: number | null;
  dailyEndMinute?: number | null;
}, now = new Date()) {
  const startsAt = new Date(discount.startAt).getTime();
  const endsAt = discount.endAt ? new Date(discount.endAt).getTime() : Number.NaN;
  if (discount.status !== 'ACTIVE' || !Number.isFinite(startsAt) || !Number.isFinite(endsAt) || startsAt > now.getTime() || now.getTime() >= endsAt) return false;
  if (discount.scheduleType !== 'DAILY_WINDOW') return true;
  if (discount.dailyStartMinute == null || discount.dailyEndMinute == null
    || !Number.isInteger(discount.dailyStartMinute) || !Number.isInteger(discount.dailyEndMinute)
    || discount.dailyStartMinute < 0 || discount.dailyStartMinute > 1439
    || discount.dailyEndMinute < 1 || discount.dailyEndMinute > 1439
    || discount.dailyStartMinute >= discount.dailyEndMinute) return false;
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now);
  const minute = Number(parts.find((part) => part.type === 'hour')?.value) * 60
    + Number(parts.find((part) => part.type === 'minute')?.value);
  return minute >= discount.dailyStartMinute && minute < discount.dailyEndMinute;
}

export function getDiscountEndsAt(discount: {
  scheduleType?: 'DATE_RANGE' | 'DAILY_WINDOW';
  dailyEndMinute?: number | null;
  endAt?: Date | string | null;
}, now = new Date()) {
  if (discount.scheduleType !== 'DAILY_WINDOW' || discount.dailyEndMinute == null) return null;
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit', hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  const endMinute = discount.dailyEndMinute;
  const dailyEnd = new Date(Date.UTC(get('year'), get('month') - 1, get('day'), Math.floor(endMinute / 60) - 7, endMinute % 60));
  const campaignEnd = discount.endAt ? new Date(discount.endAt) : null;
  return (campaignEnd && campaignEnd < dailyEnd ? campaignEnd : dailyEnd).toISOString();
}

export function compareDiscountDepth(
  a: { price: number; salePrice: number },
  b: { price: number; salePrice: number },
) {
  const rateDifference = (b.price - b.salePrice) / b.price - (a.price - a.salePrice) / a.price;
  return rateDifference || (b.price - b.salePrice) - (a.price - a.salePrice);
}
