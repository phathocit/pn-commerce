import { browserApi } from "@/lib/http/browser-api";

export type GuestOrderLookup = {
  id: string;
  orderCode: string;
  status: string;
  cancelNote: string | null;
  createdAt: string;
  receiverName: string;
  shippingAddress: string;
  subtotal: string | number;
  vatAmount: string | number;
  shippingFee: string | number;
  totalAmount: string | number;
  requiresShippingConfirmation: boolean;
  payment: { method: string; status: string; note: string | null } | null;
  items: Array<{
    id: string;
    quantity: number;
    unitPrice: string | number;
    subtotal: string | number;
    productSnapshot: { productName?: string; sku?: string; variantOptions?: Array<{ name: string; value: string }>; pcBuild?: { id: string; name: string } };
  }>;
};

export function requestGuestOrderLookupCode(orderCode: string, email: string) {
  return browserApi<{ message: string }>("/orders/guest-lookup/request-code", {
    method: "POST", skipAuth: true, cache: "no-store", body: JSON.stringify({ orderCode, email }),
  });
}

export function verifyGuestOrderLookupCode(orderCode: string, email: string, code: string) {
  return browserApi<GuestOrderLookup>("/orders/guest-lookup/verify", {
    method: "POST", skipAuth: true, cache: "no-store", body: JSON.stringify({ orderCode, email, code }),
  });
}
