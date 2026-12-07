import { browserApi } from "@/lib/http/browser-api";
import { useAuthStore } from "@/features/auth/stores/auth.store";

export type CreateOrderInput = {
  idempotencyKey: string;
  paymentMethod: "COD" | "VNPAY";
  items: Array<{ variantId: string; quantity: number; expectedUnitPrice: number; pcBuild?: { id: string; name: string } }>;
  receiverName: string;
  receiverPhone: string;
  receiverEmail: string;
  shippingProvinceCode: string;
  shippingAddressFormat: "CURRENT" | "LEGACY";
  shippingDistrictCode?: string;
  shippingWardCode: string;
  shippingAddressDetail: string;
  shippingProvider?: "GHN" | "AHAMOVE" | "MANUAL";
  requiresShippingConfirmation?: boolean;
  shippingServiceId?: string;
  expectedShippingFee?: number;
  destinationLatitude?: number;
  destinationLongitude?: number;
  note?: string;
  couponCode?: string;
  invoice?: {
    buyerType: "PERSONAL" | "BUSINESS";
    usesShippingInfo: boolean;
    name?: string;
    taxCode?: string;
    address?: string;
    email?: string;
    representative?: string;
  };
};

export type CouponPreview = { code: string; name: string; eligibleSubtotal: number; discountAmount: number; vatAmount: number };
export type AvailableCoupon = { code: string; name: string; description: string | null; discountType: "PERCENTAGE" | "FIXED"; discountValue: number; maximumDiscountAmount: number | null; minimumOrderAmount: number | null; eligibleSubtotal: number; amountNeeded: number; discountAmount: number; remainingUses: number | null; remainingUsesPerUser: number | null; allowOnDiscountedProducts: boolean; startAt: string; endAt: string; applicable: boolean; reason: string | null };

export function getAvailableCoupons(input: { items: CreateOrderInput["items"] }) {
  return browserApi<AvailableCoupon[]>("/orders/available-coupons", { method: "POST", body: JSON.stringify(input), cache: "no-store" });
}

export function previewCoupon(input: { code: string; items: CreateOrderInput["items"] }) {
  return browserApi<CouponPreview>("/orders/coupon-preview", { method: "POST", body: JSON.stringify(input), cache: "no-store" });
}

export type ShippingOptionInput = Omit<CreateOrderInput, "idempotencyKey" | "shippingProvider" | "shippingServiceId" | "expectedShippingFee" | "note" | "receiverEmail" | "couponCode">;
export type ShippingOption = { provider: "GHN" | "AHAMOVE" | "MANUAL"; serviceId: string | null; name: string; fee: number; expectedDeliveryTime?: string | null; environment: string };
export type ShippingOptions = { options: ShippingOption[]; unavailable: string[] };

export function getShippingOptions(input: ShippingOptionInput) {
  return browserApi<ShippingOptions>("/orders/shipping-options", { method: "POST", body: JSON.stringify(input), cache: "no-store" });
}

export function getCheckoutShippingFee(format: "CURRENT" | "LEGACY", provinceCode: string) {
  const auth = useAuthStore.getState();
  return browserApi<{ addressFormat: "CURRENT" | "LEGACY"; provinceCode: string; provinceName: string; fee: number } | null>(
    `/logistics/shipping-fallback-fee?format=${format}&provinceCode=${encodeURIComponent(provinceCode)}`,
    {
      skipAuth: true,
      cache: "no-store",
      headers: auth.status === "authenticated" && auth.accessToken
        ? { Authorization: `Bearer ${auth.accessToken}` }
        : {},
    },
  );
}

export type CreatedOrder = {
  id: string;
  orderCode: string;
  status: string;
  subtotal: string | number;
  discountAmount: string | number;
  vatAmount: string | number;
  totalAmount: string | number;
  items: Array<{ id: string; quantity: number; unitPrice: string | number }>;
  payment: { method: string; status: string; amount: string | number };
  paymentUrl?: string;
  requiresShippingConfirmation?: boolean;
  shippingFee?: string | number;
};

export function getVnpayAvailability() {
  return browserApi<{ enabled: boolean }>("/payments/vnpay/availability", { skipAuth: true, cache: "no-store" });
}

export function verifyVnpayReturn(query: string) {
  return browserApi<{ valid: boolean; success: boolean; orderId?: string; orderCode?: string; paymentStatus?: string; orderStatus?: string; retryAvailable?: boolean; confirmationEmailStatus?: string | null; confirmationEmailSentAt?: string | null; note?: string | null; requiresManualRefund?: boolean }>(
    `/payments/vnpay/verify-return?${query}`, { skipAuth: true, cache: "no-store" },
  );
}

export function createOrder(input: CreateOrderInput) {
  const auth = useAuthStore.getState();
  return browserApi<CreatedOrder>("/orders", {
    method: "POST",
    skipAuth: true,
    headers: auth.status === "authenticated" && auth.accessToken
      ? { Authorization: `Bearer ${auth.accessToken}` }
      : {},
    body: JSON.stringify(input),
    cache: "no-store",
  });
}

export function getConfirmationEmailStatus(orderId: string) {
  return browserApi<{ status: string; sentAt: string | null; email: string }>(
    `/orders/mine/${encodeURIComponent(orderId)}/confirmation-email`,
    { cache: "no-store" },
  );
}
