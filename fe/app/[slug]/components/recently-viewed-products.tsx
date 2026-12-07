"use client";

import { useEffect, useState } from "react";
import { RelatedProductsSection } from "./related-products-section";
import { useAuthStore } from "@/features/auth/stores/auth.store";
import { getProductBySlug, type ApiProduct } from "@/lib/api/products";
import { recordCustomerViewedProduct } from "@/lib/api/customer-history";
import { markCustomerHistoryUnsynced, readRecentHistory, recentHistoryStorageKey, rememberRecentHistory, storeCustomerHistory, syncCustomerHistory } from "@/lib/recent-history";

export function RecentlyViewedProducts({ currentSlug }: { currentSlug: string }) {
  const [products, setProducts] = useState<ApiProduct[]>([]);
  const authStatus = useAuthStore((state) => state.status);
  const userId = useAuthStore((state) => state.user?.id);

  useEffect(() => {
    if (authStatus === "loading") return;

    let active = true;
    const key = recentHistoryStorageKey("vnx-recently-viewed-v1", userId);
    void (async () => {
      let previousSlugs: string[];
      if (authStatus === "authenticated" && userId) {
        try {
          const history = await syncCustomerHistory(userId);
          previousSlugs = history.viewedProducts;
          storeCustomerHistory(userId, {
            searches: history.searches,
            viewedProducts: rememberRecentHistory(key, currentSlug, 5),
          });
          try {
            const updated = await recordCustomerViewedProduct(currentSlug);
            storeCustomerHistory(userId, updated);
          } catch {
            markCustomerHistoryUnsynced(userId);
          }
        } catch {
          previousSlugs = readRecentHistory(key);
          rememberRecentHistory(key, currentSlug, 5);
          markCustomerHistoryUnsynced(userId);
        }
      } else {
        previousSlugs = readRecentHistory(key);
        rememberRecentHistory(key, currentSlug, 5);
      }

      const items = await Promise.all(
        previousSlugs.filter((slug) => slug !== currentSlug).slice(0, 4).map(getProductBySlug),
      );
      if (active) setProducts(items.filter((item): item is ApiProduct => item?.status === "PUBLISHED"));
    })();

    return () => {
      active = false;
    };
  }, [authStatus, currentSlug, userId]);

  return products.length > 0
    ? <RelatedProductsSection
        products={products}
        title="Đã xem gần đây"
        compactTitle
      />
    : null;
}
