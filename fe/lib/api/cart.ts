export interface CartValidationSuccess {
  valid: true;
  variantId: string;
  productId: string;
  productSlug?: string;
  imageUrl?: string | null;
  productName: string;
  sku: string | null;
  price: number;
  comparePrice?: number | null;
  vatRate: number;
  quantity: number;
  inventoryMode: string;
  message?: string;
}

export interface CartValidationError {
  valid: false;
  errorCode?: string;
  message: string;
  errors?: Array<{ field?: string; message: string }>;
}

export type CartValidationResult = CartValidationSuccess | CartValidationError;

export interface CartResolvedItem {
  variantId: string;
  productId: string | null;
  productSlug: string | null;
  productName: string;
  variantName: string | null;
  sku: string | null;
  imageUrl: string | null;
  pricingMode: "FIXED" | "CONTACT";
  price: number | null;
  comparePrice?: number | null;
  vatRate: number;
  inventoryMode: "TRACKED" | "ORDER_ON_REQUEST";
  availableQuantity: number | null;
  purchasable: boolean;
  reason: string | null;
  message: string | null;
}

export interface ResolveCartItemsResponse {
  items: CartResolvedItem[];
  allPurchasable: boolean;
}

export interface PersistentCartItem extends CartResolvedItem {
  lineId: string;
  quantity: number;
  selected: boolean;
  pcBuild?: { id: string; name: string };
}

export interface PersistentCartResponse {
  items: PersistentCartItem[];
  allPurchasable: boolean;
}

function cartAuthHeaders(): HeadersInit {
  const state = useAuthStore.getState();
  return state.status === 'authenticated' && state.accessToken
    ? { Authorization: `Bearer ${state.accessToken}` }
    : {};
}

export function getPersistentCart() {
  return browserApi<PersistentCartResponse>('/cart', {
    skipAuth: true,
    cache: 'no-store',
    headers: cartAuthHeaders(),
  });
}

export function importLocalCart(
  migrationId: string,
  items: Array<{ variantId: string; quantity: number; selected: boolean }>,
) {
  return browserApi<PersistentCartResponse>('/cart/local-import', {
    method: 'POST',
    skipAuth: true,
    cache: 'no-store',
    headers: cartAuthHeaders(),
    body: JSON.stringify({ migrationId, items }),
  });
}

export function addPersistentCartItem(variantId: string, quantity: number, expectedUnitPrice: number, pcBuild?: { id: string; name: string }) {
  return browserApi<PersistentCartResponse>('/cart/items', {
    method: 'POST',
    skipAuth: true,
    cache: 'no-store',
    headers: cartAuthHeaders(),
    body: JSON.stringify({ variantId, quantity, expectedUnitPrice, ...(pcBuild ? { pcBuild } : {}) }),
  });
}

export function prepareBuyNowCartItem(productId: string, variantId: string, expectedUnitPrice: number) {
  return browserApi<PersistentCartResponse>('/cart/buy-now', {
    method: 'POST',
    skipAuth: true,
    cache: 'no-store',
    headers: cartAuthHeaders(),
    body: JSON.stringify({ productId, variantId, expectedUnitPrice }),
  });
}

export function setPersistentCartQuantity(variantId: string, quantity: number) {
  return browserApi<PersistentCartResponse>(
    `/cart/items/${encodeURIComponent(variantId)}`,
    {
      method: 'PUT',
      skipAuth: true,
      cache: 'no-store',
      headers: cartAuthHeaders(),
      body: JSON.stringify({ quantity }),
    },
  );
}

export function setPersistentCartSelection(
  variantId: string,
  selected: boolean,
) {
  return browserApi<PersistentCartResponse>(
    `/cart/items/${encodeURIComponent(variantId)}`,
    {
      method: 'PATCH',
      skipAuth: true,
      cache: 'no-store',
      headers: cartAuthHeaders(),
      body: JSON.stringify({ selected }),
    },
  );
}

export function setPersistentCartSelectionAll(selected: boolean) {
  return browserApi<PersistentCartResponse>('/cart/selection', {
    method: 'PATCH',
    skipAuth: true,
    cache: 'no-store',
    headers: cartAuthHeaders(),
    body: JSON.stringify({ selected }),
  });
}

export function removePersistentCartItem(variantId: string) {
  return browserApi<PersistentCartResponse>(
    `/cart/items/${encodeURIComponent(variantId)}`,
    {
      method: 'DELETE',
      skipAuth: true,
      cache: 'no-store',
      headers: cartAuthHeaders(),
    },
  );
}

export function clearPersistentCart() {
  return browserApi<PersistentCartResponse>('/cart', {
    method: 'DELETE',
    skipAuth: true,
    cache: 'no-store',
    headers: cartAuthHeaders(),
  });
}

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:3002/api/v1";

export async function validateCartItemApi(
  variantId: string,
  quantity: number = 1,
): Promise<CartValidationResult> {
  try {
    const res = await fetch(`${API_URL}${withApiTrailingSlash("/cart/validate-item")}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ variantId, quantity }),
    });

    const json = await res.json();
    if (!res.ok) {
      const msg =
        json.message ||
        json.errors?.[0]?.message ||
        "Sản phẩm không hợp lệ để thêm vào giỏ hàng";
      return {
        valid: false,
        errorCode: json.code || json.errorCode,
        message: msg,
        errors: json.errors,
      };
    }

    const data = json.data ?? json;
    return {
      valid: true,
      variantId: data.variantId,
      productId: data.productId,
      productSlug: data.productSlug,
      imageUrl: data.imageUrl,
      productName: data.productName,
      sku: data.sku,
      price: Number(data.price),
      comparePrice: data.comparePrice == null ? null : Number(data.comparePrice),
      vatRate: Number(data.vatRate ?? 10),
      quantity: data.quantity,
      inventoryMode: data.inventoryMode,
      message: data.message,
    };
  } catch (err: unknown) {
    return {
      valid: false,
      message:
        err instanceof Error
          ? err.message
          : "Không thể kết nối đến máy chủ kiểm tra giỏ hàng",
    };
  }
}

export async function resolveCartItemsApi(
  items: Array<{ variantId: string; quantity: number }>,
): Promise<ResolveCartItemsResponse> {
  if (items.length === 0) {
    return { items: [], allPurchasable: true };
  }

  const res = await fetch(`${API_URL}${withApiTrailingSlash("/cart/resolve-items")}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      items: items.map((i) => ({
        variantId: i.variantId,
        quantity: Math.max(1, Math.floor(i.quantity)),
      })),
    }),
  });

  if (!res.ok) {
    throw new Error(`Lỗi cập nhật giỏ hàng: ${res.status}`);
  }

  const json = await res.json();
  const data = json.data ?? json;
  return {
    items: data.items ?? [],
    allPurchasable: data.allPurchasable ?? false,
  };
}
import { browserApi } from '@/lib/http/browser-api';
import { withApiTrailingSlash } from './client';
import { useAuthStore } from '@/features/auth/stores/auth.store';
