import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { CommonStatus, CouponDiscountType } from 'src/../generated/prisma/client';

const isVietnamMidnight = (value: string) => {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return false;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)?.value;
  return date.getTime() === new Date(`${part('year')}-${part('month')}-${part('day')}T00:00:00+07:00`).getTime();
};
const dateText = z.string().datetime({ offset: true });
const promotionDateBoundary = dateText.refine(isVietnamMidnight, 'Ngày phải bắt đầu lúc 00:00 theo giờ Việt Nam.');
const validDiscountValue = (type: CouponDiscountType, value: number) => type === CouponDiscountType.PERCENTAGE
  ? Number.isSafeInteger(value) && value >= 1 && value <= 99
  : Number.isSafeInteger(value) && value >= 1_000 && value % 1_000 === 0;

const productDiscountFields = z.object({
  variantId: z.string().min(1),
  discountType: z.enum(CouponDiscountType),
  discountValue: z.number().finite().positive(),
  scheduleType: z.enum(['DATE_RANGE', 'DAILY_WINDOW']).default('DATE_RANGE'),
  startAt: promotionDateBoundary,
  endAt: promotionDateBoundary,
  dailyStartMinute: z.number().int().min(0).max(1439).nullable().optional(),
  dailyEndMinute: z.number().int().min(1).max(1439).nullable().optional(),
  status: z.enum(CommonStatus).default(CommonStatus.ACTIVE),
});

const validSchedule = (value: { scheduleType?: string; dailyStartMinute?: number | null; dailyEndMinute?: number | null }) => value.scheduleType !== 'DAILY_WINDOW'
  || (value.dailyStartMinute != null && value.dailyEndMinute != null && value.dailyStartMinute < value.dailyEndMinute);

export const productDiscountSchema = productDiscountFields.refine((value) => new Date(value.endAt) > new Date(value.startAt), {
  path: ['endAt'], message: 'Thời điểm kết thúc phải sau thời điểm bắt đầu.',
}).refine(validSchedule, {
  path: ['dailyEndMinute'], message: 'Giờ kết thúc phải sau giờ bắt đầu trong ngày.',
}).refine((value) => validDiscountValue(value.discountType, value.discountValue), {
  path: ['discountValue'], message: 'Phần trăm giảm phải là số nguyên từ 1–99%; mức giảm tiền phải là bội số 1.000 ₫.',
});

export class ProductDiscountDto extends createZodDto(productDiscountSchema) {}

export const productDiscountCampaignSchema = productDiscountFields.omit({ variantId: true }).extend({
  name: z.string().trim().min(2).max(120),
  variantIds: z.array(z.string().min(1)).min(1).max(500).refine((ids) => new Set(ids).size === ids.length, 'Không được chọn trùng phiên bản.'),
}).refine((value) => new Date(value.endAt) > new Date(value.startAt), {
  path: ['endAt'], message: 'Thời điểm kết thúc phải sau thời điểm bắt đầu.',
}).refine(validSchedule, {
  path: ['dailyEndMinute'], message: 'Giờ kết thúc phải sau giờ bắt đầu trong ngày.',
}).refine((value) => validDiscountValue(value.discountType, value.discountValue), {
  path: ['discountValue'], message: 'Phần trăm giảm phải là số nguyên từ 1–99%; mức giảm tiền phải là bội số 1.000 ₫.',
});
export class ProductDiscountCampaignDto extends createZodDto(productDiscountCampaignSchema) {}

export const updateProductDiscountCampaignSchema = productDiscountFields.omit({ variantId: true }).partial().extend({
  name: z.string().trim().min(2).max(120).optional(),
}).refine((value) => !value.startAt || !value.endAt || new Date(value.endAt) > new Date(value.startAt), {
  path: ['endAt'], message: 'Thời điểm kết thúc phải sau thời điểm bắt đầu.',
}).refine((value) => value.scheduleType !== 'DAILY_WINDOW' || value.dailyStartMinute == null || value.dailyEndMinute == null || value.dailyStartMinute < value.dailyEndMinute, {
  path: ['dailyEndMinute'], message: 'Giờ kết thúc phải sau giờ bắt đầu trong ngày.',
}).refine((value) => value.discountValue == null || !value.discountType || validDiscountValue(value.discountType, value.discountValue), {
  path: ['discountValue'], message: 'Phần trăm giảm phải là số nguyên từ 1–99%; mức giảm tiền phải là bội số 1.000 ₫.',
});
export class UpdateProductDiscountCampaignDto extends createZodDto(updateProductDiscountCampaignSchema) {}

export const updateProductDiscountSchema = productDiscountFields.omit({ variantId: true }).partial().extend({
  status: z.enum(CommonStatus).optional(),
}).refine((value) => !value.startAt || !value.endAt || new Date(value.endAt) > new Date(value.startAt), {
  path: ['endAt'], message: 'Thời điểm kết thúc phải sau thời điểm bắt đầu.',
}).refine((value) => value.scheduleType !== 'DAILY_WINDOW' || value.dailyStartMinute == null || value.dailyEndMinute == null || value.dailyStartMinute < value.dailyEndMinute, {
  path: ['dailyEndMinute'], message: 'Giờ kết thúc phải sau giờ bắt đầu trong ngày.',
}).refine((value) => value.discountValue == null || !value.discountType || validDiscountValue(value.discountType, value.discountValue), {
  path: ['discountValue'], message: 'Phần trăm giảm phải là số nguyên từ 1–99%; mức giảm tiền phải là bội số 1.000 ₫.',
});
export class UpdateProductDiscountDto extends createZodDto(updateProductDiscountSchema) {}

const couponFields = z.object({
  code: z.string().trim().min(6).max(40).regex(/^[A-Za-z0-9_-]+$/, 'Mã chỉ gồm chữ, số, gạch ngang hoặc gạch dưới.')
    .transform((value) => value.toUpperCase())
    .refine((value) => value.startsWith('PNTECH') && value.length > 'PNTECH'.length, 'Mã voucher phải bắt đầu bằng PNTECH và có ít nhất một ký tự phía sau.'),
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).optional().nullable(),
  discountType: z.enum(CouponDiscountType),
  discountValue: z.number().positive(),
  allowOnDiscountedProducts: z.boolean(),
  minimumOrderAmount: z.number().nonnegative().optional().nullable(),
  maximumDiscountAmount: z.number().positive().optional().nullable(),
  usageLimit: z.number().int().positive().optional().nullable(),
  usageLimitPerUser: z.number().int().positive().optional().nullable(),
  startAt: dateText,
  endAt: dateText,
  status: z.enum(CommonStatus).default(CommonStatus.ACTIVE),
});

export const couponSchema = couponFields.extend({ allowOnDiscountedProducts: z.boolean().default(false) }).refine((value) => new Date(value.endAt) > new Date(value.startAt), {
  path: ['endAt'], message: 'Thời điểm kết thúc phải sau thời điểm bắt đầu.',
}).refine((value) => value.discountType !== 'PERCENTAGE' || value.discountValue < 100, {
  path: ['discountValue'], message: 'Phần trăm giảm phải nhỏ hơn 100%.',
}).refine((value) => value.discountType !== 'FIXED' || Number.isInteger(value.discountValue), {
  path: ['discountValue'], message: 'Mức giảm tiền phải là số nguyên đồng.',
}).refine((value) => value.usageLimit == null || value.usageLimitPerUser == null || value.usageLimitPerUser <= value.usageLimit, {
  path: ['usageLimitPerUser'], message: 'Giới hạn mỗi khách không thể lớn hơn tổng lượt dùng.',
});

export class CouponAdminDto extends createZodDto(couponSchema) {}

export const updateCouponSchema = couponFields.partial().extend({
  status: z.enum(CommonStatus).optional(),
}).refine((value) => !value.startAt || !value.endAt || new Date(value.endAt) > new Date(value.startAt), {
  path: ['endAt'], message: 'Thời điểm kết thúc phải sau thời điểm bắt đầu.',
}).refine((value) => value.discountType !== 'PERCENTAGE' || value.discountValue == null || value.discountValue < 100, {
  path: ['discountValue'], message: 'Phần trăm giảm phải nhỏ hơn 100%.',
}).refine((value) => value.discountType !== 'FIXED' || value.discountValue == null || Number.isInteger(value.discountValue), {
  path: ['discountValue'], message: 'Mức giảm tiền phải là số nguyên đồng.',
}).refine((value) => value.usageLimit == null || value.usageLimitPerUser == null || value.usageLimitPerUser <= value.usageLimit, {
  path: ['usageLimitPerUser'], message: 'Giới hạn mỗi khách không thể lớn hơn tổng lượt dùng.',
});
export class UpdateCouponAdminDto extends createZodDto(updateCouponSchema) {}
