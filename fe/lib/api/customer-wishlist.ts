import { browserApi } from "@/lib/http/browser-api";

export type CustomerWishlistEntry = {
  id: string;
  productId: string;
  variantId: string | null;
  createdAt: string;
  available: boolean;
  product: {
    id: string;
    name: string;
    slug: string;
    status: string;
    deletedAt: string | null;
    shortDescription: string | null;
    brand: { name: string } | null;
    images: Array<{ storageKey: string; alt: string | null }>;
  };
  variant: {
    id: string;
    sku: string | null;
    status: string;
    deletedAt: string | null;
    pricingMode: "FIXED" | "CONTACT";
    price: string | number | null;
    optionValues: Array<{ value: { value: string; option: { name: string } } }>;
  } | null;
};

export function getCustomerWishlist() {
  return browserApi<CustomerWishlistEntry[]>("/customer/wishlist", { cache: "no-store" });
}

export function saveCustomerWishlist(productId: string, variantId?: string) {
  return browserApi<CustomerWishlistEntry[]>("/customer/wishlist", {
    method: "POST",
    cache: "no-store",
    body: JSON.stringify({ productId, ...(variantId ? { variantId } : {}) }),
  });
}

export function removeCustomerWishlist(productId: string) {
  return browserApi<CustomerWishlistEntry[]>(`/customer/wishlist/${encodeURIComponent(productId)}`, {
    method: "DELETE",
    cache: "no-store",
  });
}
