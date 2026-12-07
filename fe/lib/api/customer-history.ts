import { browserApi } from "@/lib/http/browser-api";

export type CustomerHistory = { searches: string[]; viewedProducts: string[] };

export function getCustomerHistory() {
  return browserApi<CustomerHistory>("/customer/history", { cache: "no-store" });
}

export function mergeCustomerHistory(history: CustomerHistory) {
  return browserApi<CustomerHistory>("/customer/history/merge", {
    method: "POST",
    cache: "no-store",
    body: JSON.stringify({ searches: history.searches, viewedProductSlugs: history.viewedProducts }),
  });
}

export function recordCustomerSearch(query: string) {
  return browserApi<CustomerHistory>("/customer/history/searches", {
    method: "POST",
    cache: "no-store",
    body: JSON.stringify({ query }),
  });
}

export function removeCustomerSearch(query?: string) {
  return browserApi<CustomerHistory>(`/customer/history/searches${query ? `?query=${encodeURIComponent(query)}` : ""}`, {
    method: "DELETE",
    cache: "no-store",
  });
}

export function recordCustomerViewedProduct(productSlug: string) {
  return browserApi<CustomerHistory>("/customer/history/views", {
    method: "POST",
    cache: "no-store",
    body: JSON.stringify({ productSlug }),
  });
}

export function clearCustomerViewedProducts() {
  return browserApi<CustomerHistory>("/customer/history/views", {
    method: "DELETE",
    cache: "no-store",
  });
}
