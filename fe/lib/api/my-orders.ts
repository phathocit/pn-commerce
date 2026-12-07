import { browserApi } from "@/lib/http/browser-api";
import type { OrderStatus } from "@/lib/api/admin-orders";

export type MyOrder = {
  id: string;
  orderCode: string;
  status: OrderStatus;
  cancelReason?: string | null;
  cancelNote?: string | null;
  createdAt: string;
  expiresAt?: string | null;
  totalAmount: string | number;
  vatAmount: string | number;
  requiresShippingConfirmation?: boolean;
  hasUnreviewedReview?: boolean;
  _count?: { items: number };
  payment: { method: string; status: string; note?: string | null } | null;
  shipment?: { provider: "GHN" | "AHAMOVE" | "MANUAL"; status: string; subStatus?: string | null; deliveryStatus?: string | null; externalId: string | null; trackingUrl: string | null } | null;
};

export type MyOrderListResponse = {
  data: MyOrder[];
  meta: { page: number; limit: number; total: number; totalPages: number; statusSummary: Record<OrderStatus, number> };
};

export type MyOrderDetail = MyOrder & {
  receiverName: string;
  receiverPhone: string;
  receiverEmail: string;
  shippingProvince: string;
  shippingWard: string;
  shippingAddressDetail: string;
  shippingAddress: string;
  note: string | null;
  subtotal: string | number;
  shippingFee: string | number;
  items: Array<{
    id: string;
    variantId: string;
    quantity: number;
    unitPrice: string | number;
    subtotal: string | number;
    productSnapshot: {
      productName?: string;
      pcBuild?: { id: string; name: string };
      productSlug?: string;
      sku?: string;
      variantOptions?: Array<{ name: string; value: string }>;
      imageKey?: string | null;
    };
    variant?: { product: { slug: string; status: string; reviews: Array<{ id: string }> } };
  }>;
};

export function getMyOrders(page = 1, q = "", from = "", to = "", status = "") {
  const query = new URLSearchParams({ page: String(page) });
  if (q.trim()) query.set("q", q.trim());
  if (from) query.set("from", from);
  if (to) query.set("to", to);
  if (status) query.set("status", status);
  return browserApi<MyOrderListResponse>(`/orders/mine?${query}`, {
    cache: "no-store",
    preserveMeta: true,
  });
}

export function getMyOrder(id: string) {
  return browserApi<MyOrderDetail>(`/orders/mine/${encodeURIComponent(id)}`, {
    cache: "no-store",
  });
}

export function retryVnpayPayment(id: string) {
  return browserApi<{ id: string; orderCode: string; paymentUrl?: string }>(`/orders/mine/${encodeURIComponent(id)}/retry-payment`, {
    method: "POST",
    cache: "no-store",
  });
}
