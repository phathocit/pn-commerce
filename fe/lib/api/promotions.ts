import { browserApi } from "../http/browser-api";

export type ProductDiscount = {
  id: string;
  variantId: string;
  discountType: "PERCENTAGE" | "FIXED";
  discountValue: string | number;
  scheduleType: "DATE_RANGE" | "DAILY_WINDOW";
  startAt: string;
  endAt: string | null;
  dailyStartMinute: number | null;
  dailyEndMinute: number | null;
  status: "ACTIVE" | "INACTIVE";
  variant: {
    id: string;
    sku: string | null;
    price: string | number | null;
    product: { id: string; name: string; slug: string; deletedAt?: string | null };
    optionValues: { value: { value: string; option: { name: string } } }[];
  };
};

export type PromotionCoupon = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  discountType: "PERCENTAGE" | "FIXED";
  discountValue: string | number;
  allowOnDiscountedProducts: boolean;
  minimumOrderAmount: string | number | null;
  maximumDiscountAmount: string | number | null;
  usageLimit: number | null;
  usedCount: number;
  usageLimitPerUser: number | null;
  startAt: string;
  endAt: string;
  status: "ACTIVE" | "INACTIVE";
  _count?: { usages: number };
};

export type PromotionPage<T> = { items: T[]; page: number; limit: number; total: number; totalPages: number };
export type PromotionVariant = {
  id: string;
  sku: string | null;
  price: string | number | null;
  product: { name: string };
  optionValues: { value: { value: string; option: { name: string } } }[];
};

export type BulkDiscountVariant = {
  id: string;
  sku: string | null;
  status: "ACTIVE" | "INACTIVE";
  pricingMode: "FIXED" | "CONTACT";
  price: string | number | null;
  optionValues: { value: { value: string; option: { name: string } } }[];
  discounts: { status: "ACTIVE" | "INACTIVE"; startAt: string; endAt: string | null }[];
};
export type BulkDiscountProduct = {
  id: string;
  name: string;
  slug: string;
  categoryIds: string[];
  variants: BulkDiscountVariant[];
};
export type BulkDiscountCategory = { id: string; name: string };
export type ProductDiscountCampaign = {
  id: string;
  name: string;
  discountType: "PERCENTAGE" | "FIXED";
  discountValue: string | number;
  scheduleType: "DATE_RANGE" | "DAILY_WINDOW";
  startAt: string;
  endAt: string;
  dailyStartMinute: number | null;
  dailyEndMinute: number | null;
  status: "ACTIVE" | "INACTIVE";
  createdAt: string;
  _count: { discounts: number };
};

const qs = (values: Record<string, string | number | undefined>) => {
  const params = new URLSearchParams();
  Object.entries(values).forEach(([key, value]) => { if (value !== undefined && value !== "") params.set(key, String(value)); });
  return params.toString();
};

export const getProductDiscounts = (params: Record<string, string | number | undefined>) => browserApi<PromotionPage<ProductDiscount>>(`/admin/promotions/discounts?${qs(params)}`);
export const searchPromotionVariants = (q: string) => browserApi<PromotionVariant[]>(`/admin/promotions/variants?${qs({ q })}`);
export const searchBulkDiscountProducts = (params: Record<string, string | number | undefined>) => browserApi<PromotionPage<BulkDiscountProduct>>(`/admin/promotions/bulk-products?${qs(params)}`);
export const getBulkDiscountCategories = () => browserApi<BulkDiscountCategory[]>('/admin/promotions/bulk-categories');
export const getProductDiscountCampaigns = (params: Record<string, string | number | undefined>) => browserApi<PromotionPage<ProductDiscountCampaign>>(`/admin/promotions/discount-campaigns?${qs(params)}`);
export const getProductDiscountCampaign = (id: string) => browserApi<ProductDiscountCampaign & { discounts: ProductDiscount[] }>(`/admin/promotions/discount-campaigns/${encodeURIComponent(id)}`);
export const createProductDiscountCampaign = (data: object) => browserApi<ProductDiscountCampaign>('/admin/promotions/discount-campaigns', { method: 'POST', body: JSON.stringify(data) });
export const updateProductDiscountCampaign = (id: string, data: object) => browserApi<ProductDiscountCampaign>(`/admin/promotions/discount-campaigns/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(data) });
export const createProductDiscount = (data: object) => browserApi<ProductDiscount>("/admin/promotions/discounts", { method: "POST", body: JSON.stringify(data) });
export const updateProductDiscount = (id: string, data: object) => browserApi<ProductDiscount>(`/admin/promotions/discounts/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(data) });
export const getPromotionCoupons = (params: Record<string, string | number | undefined>) => browserApi<PromotionPage<PromotionCoupon>>(`/admin/promotions/coupons?${qs(params)}`);
export const createPromotionCoupon = (data: object) => browserApi<PromotionCoupon>("/admin/promotions/coupons", { method: "POST", body: JSON.stringify(data) });
export const updatePromotionCoupon = (id: string, data: object) => browserApi<PromotionCoupon>(`/admin/promotions/coupons/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(data) });
