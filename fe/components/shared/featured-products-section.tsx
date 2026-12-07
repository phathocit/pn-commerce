"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import dynamic from "next/dynamic";
import { ProductCard } from "@/components/shared/product-card";
import { getBestSellingProducts, getFlashSaleProducts, getNewestProducts, getSaleProducts, getMediaUrl, type ApiProduct } from "@/lib/api/products";
import type { CatalogCardProduct } from "@/lib/catalog-card-product";
import { getDisplayVariant } from "@/lib/catalog-card-product";
import { useProductComparison } from "@/lib/hooks/use-product-comparison";
import Autoplay from "embla-carousel-autoplay";
import { RefreshCw, AlertTriangle, Sparkles, TrendingUp, Tag, Zap } from "lucide-react";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "@/components/ui/carousel";

const QuickViewModal = dynamic(
  () => import("@/components/shared/quick-view-modal").then((module) => module.QuickViewModal),
  { ssr: false },
);

type MappedCardProduct = CatalogCardProduct & {
  id: string;
  category: string;
  brand: string;
  comparePrice: number | null;
  promotionEndsAt?: string | null;
  pricingMode: "FIXED" | "CONTACT";
};

function mapApiProductToCard(p: ApiProduct): MappedCardProduct {
  const defaultVariant = getDisplayVariant(p.variants, p.featuredVariantId);
  const isFixed =
    defaultVariant?.pricingMode === "FIXED" &&
    defaultVariant.price != null &&
    Number(defaultVariant.price) > 0;
  const price = isFixed ? Number(defaultVariant.price) : 0;

  return {
    id: p.id,
    variantId: defaultVariant?.id,
    variantLabel: p.featuredVariantId ? defaultVariant?.optionValues?.map((item) => `${item.value.option.name}: ${item.value.value}`).join(" · ") : undefined,
    variants: p.variants,
    reviewSummary: p.reviewSummary,
    soldQuantity: p.soldQuantity,
    slug: p.slug,
    name: p.name,
    category: p.categories?.[0]?.category?.name || "Khác",
    brand: p.brand?.name || "Khác",
    productTypeId: p.productType?.id,
    productTypeName: p.productType?.name,
    productSpecifications: p.specifications,
    price,
    comparePrice: defaultVariant?.comparePrice != null ? Number(defaultVariant.comparePrice) : null,
    promotionEndsAt: defaultVariant?.promotionEndsAt,
    pricingMode: defaultVariant?.pricingMode || (isFixed ? "FIXED" : "CONTACT"),
    images:
      p.images
        ?.map((i) => getMediaUrl(i.storageKey))
        .filter(Boolean) || [],
  };
}

type FeaturedMode = "sale" | "flash-sale" | "best-selling" | "newest";
type FeaturedProductsByMode = Record<FeaturedMode, MappedCardProduct[]>;

const emptyProductsByMode = (): FeaturedProductsByMode => ({
  "flash-sale": [],
  sale: [],
  "best-selling": [],
  newest: [],
});

const featuredTabs = [
  { mode: "flash-sale", label: "Flash Sale", Icon: Zap },
  { mode: "sale", label: "Sale đậm", Icon: Tag },
  { mode: "best-selling", label: "Bán chạy", Icon: TrendingUp },
  { mode: "newest", label: "Hàng mới", Icon: Sparkles },
] as const;

export function FeaturedProductsSection() {
  const [compareProducts, setCompareProducts] = useProductComparison();
  const [productsByMode, setProductsByMode] = useState<FeaturedProductsByMode>(emptyProductsByMode);
  const [mode, setMode] = useState<FeaturedMode>("flash-sale");
  const [quickViewProduct, setQuickViewProduct] = useState<CatalogCardProduct | null>(null);
  const [quickViewBuyNow, setQuickViewBuyNow] = useState(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);
  const products = productsByMode[mode];
  const availableTabs = featuredTabs;
  const carouselOptions = useMemo(() => ({ align: "start" as const, loop: products.length > 5 }), [products.length]);
  const carouselPlugins = useMemo(() => [Autoplay({
    delay: 3500,
    stopOnInteraction: false,
    stopOnMouseEnter: true,
  })], []);

  const isSale = mode === "sale";
  const isFlashSale = mode === "flash-sale";
  const title = featuredTabs.find((tab) => tab.mode === mode)!.label;
  const isBestSelling = mode === "best-selling";
  const ActiveIcon = featuredTabs.find((tab) => tab.mode === mode)!.Icon;
  const hideEmptyMobileFlashSale = mode === "flash-sale" && !loading && !error && products.length === 0;
  const toggleCompare = (product: CatalogCardProduct) => {
    const selected = compareProducts.some((item) => String(item.id) === String(product.id));
    const next = selected
      ? compareProducts.filter((item) => String(item.id) !== String(product.id))
      : compareProducts.length < 3 && (!compareProducts.length || compareProducts[0].productTypeId === product.productTypeId)
        ? [...compareProducts, product]
        : compareProducts;
    setCompareProducts(next);
  };
  const fetchProducts = useCallback(async () => {
    const currentRequest = ++requestId.current;
    setLoading(true);
    setError(null);
    const loaders: Record<FeaturedMode, () => Promise<{ data: ApiProduct[] }>> = {
      "flash-sale": getFlashSaleProducts,
      sale: getSaleProducts,
      "best-selling": getBestSellingProducts,
      newest: getNewestProducts,
    };
    const results = await Promise.allSettled(
      featuredTabs.map(async ({ mode: tabMode }) => {
        const result = await loaders[tabMode]();
        return [tabMode, result.data.map(mapApiProductToCard)] as const;
      }),
    );
    if (currentRequest !== requestId.current) return;

    const nextProducts = emptyProductsByMode();
    let failedCount = 0;
    let firstError: unknown;
    results.forEach((result) => {
      if (result.status === "fulfilled") {
        nextProducts[result.value[0]] = result.value[1];
      } else {
        failedCount += 1;
        firstError ??= result.reason;
      }
    });

    setProductsByMode(nextProducts);
    const preferredMode = featuredTabs.find((tab) => nextProducts[tab.mode].length > 0)?.mode;
    setMode(preferredMode ?? "newest");
    if (!preferredMode && failedCount === featuredTabs.length) {
      setError(firstError instanceof Error ? firstError.message : "Không thể tải danh sách sản phẩm.");
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void fetchProducts(); }, 0);
    return () => {
      window.clearTimeout(timer);
      requestId.current += 1;
    };
  }, [fetchProducts]);

  return (
    <section className={`w-full py-2 lg:py-3 bg-transparent ${hideEmptyMobileFlashSale ? "hidden sm:block" : ""}`}>
      <div className="mx-auto w-full max-w-[1320px]">
          <div className="rounded-[4px] border border-[#e2e8df] bg-[#fbfcf8] p-3 shadow-[0_4px_18px_rgba(25,40,20,.035)] transition-shadow duration-200 hover:shadow-[0_8px_24px_rgba(25,40,20,.07)] sm:p-4 lg:p-5">
          <div className="mb-4 flex flex-col gap-3 border-b border-slate-200/80 pb-3.5 lg:flex-row lg:items-center lg:justify-between">
            <div aria-label="Nhóm ưu đãi và sản phẩm" className="grid w-full grid-cols-2 gap-1 sm:grid-cols-4 lg:ml-auto lg:w-auto">
              {availableTabs.map(({ mode: tabMode, label, Icon }) => {
                const active = mode === tabMode;
                const tabColor = active
                  ? "border-b-[3px] border-b-[#6c982a] bg-[#edf7dc]"
                  : "border-b-[#dce8ce] hover:bg-[#f5f9ee]";
                return (
                  <button
                    key={tabMode}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      if (!active) setMode(tabMode);
                    }}
                    className={`inline-flex min-w-0 w-full cursor-pointer items-center justify-center gap-1.5 border-b-2 px-2 py-2 text-xs font-semibold transition-colors duration-200 sm:gap-2 sm:px-3 sm:text-sm ${tabColor}`}
                  >
                    <Icon className="h-4 w-4 shrink-0 text-[#5e8127]" aria-hidden="true" />
                    <span className={`whitespace-nowrap text-[#344329] ${active ? "font-bold" : ""}`}>
                      {label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Content States */}
          {error ? (
            /* Error / Retry State */
            <div className="py-8 px-4 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-600 border border-amber-200">
                <AlertTriangle className="h-6 w-6" />
              </div>
              <p className="text-sm font-semibold text-slate-700 mb-1">
                Không thể tải {title.toLowerCase()}
              </p>
              <p className="text-xs text-slate-500 mb-4 max-w-md mx-auto">
                {error}
              </p>
              <button
                type="button"
                onClick={fetchProducts}
                className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-vnx-primary px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-vnx-primary-hover"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Thử lại
              </button>
            </div>
          ) : !loading && products.length === 0 ? (
            /* Empty State */
            <div className="py-10 text-center">
              <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                <ActiveIcon className="h-5 w-5" />
              </div>
              <p className="text-sm text-slate-500 font-medium">
                {isSale ? "Hiện chưa có sản phẩm đang giảm giá theo ngày." : isFlashSale ? "Hiện chưa có sản phẩm trong khung giờ Flash Sale." : isBestSelling ? "Chưa có sản phẩm từ đơn hàng hoàn tất." : "Hiện chưa có sản phẩm mới nào được xuất bản."}
              </p>
            </div>
          ) : (
            /* Carousel Products State */
            <div className="relative min-w-0">
              {loading && (
                <div className="sr-only" role="status" aria-label="Đang tải sản phẩm" aria-busy="true" />
              )}
              <Carousel
                opts={carouselOptions}
                plugins={carouselPlugins}
                className="w-full"
              >
                <CarouselContent className="-ml-2 py-2 sm:-ml-3">
                  {loading ? Array.from({ length: 5 }).map((_, i) => (
                    <CarouselItem
                      key={`skeleton-${i}`}
                      aria-hidden="true"
                      className="basis-1/2 pl-2 sm:basis-1/3 sm:pl-3 md:basis-1/4 lg:basis-1/5"
                    >
                      <article className="flex h-full flex-col overflow-hidden rounded-[4px] border border-[#e2e8df] bg-white">
                        <div className="aspect-[4/3] w-full animate-pulse bg-[#f1f4ee] sm:aspect-square" />
                        <div className="flex flex-1 flex-col p-2.5 sm:p-4">
                          <div className="flex justify-between gap-3">
                            <div className="h-3 w-1/3 animate-pulse rounded-[3px] bg-[#f1f4ee]" />
                            <div className="h-3 w-1/4 animate-pulse rounded-[3px] bg-[#f1f4ee]" />
                          </div>
                          <div className="mt-2 h-10 w-full animate-pulse rounded-[3px] bg-[#f1f4ee]" />
                          <div className="mt-1 h-4 w-2/5 animate-pulse rounded-[3px] bg-[#f1f4ee]" />
                          <div className="mt-auto flex flex-col gap-2 pt-2 sm:flex-row sm:items-end sm:justify-between sm:pt-4">
                            <div className="h-6 w-2/3 animate-pulse rounded-[3px] bg-[#edf7dc]" />
                            <div className="h-10 w-10 animate-pulse rounded-[4px] bg-[#edf7dc]" />
                          </div>
                        </div>
                      </article>
                    </CarouselItem>
                  )) : products.map((product) => (
                    <CarouselItem
                      key={`${product.id}-${product.variantId ?? "default"}`}
                      className="basis-1/2 pl-2 sm:basis-1/3 sm:pl-3 md:basis-1/4 lg:basis-1/5"
                    >
                      <div className="h-full">
                        <ProductCard
                          product={product}
                          onCompare={() => toggleCompare(product)}
                          isCompared={compareProducts.some((item) => String(item.id) === String(product.id))}
                          compareDisabled={
                            !compareProducts.some((item) => String(item.id) === String(product.id)) &&
                            (compareProducts.length >= 3 || (!!compareProducts.length && compareProducts[0].productTypeId !== product.productTypeId))
                          }
                          onQuickView={(item, buyNowOnSelect) => {
                            setQuickViewProduct(item);
                            setQuickViewBuyNow(!!buyNowOnSelect);
                          }}
                        />
                      </div>
                    </CarouselItem>
                  ))}
                </CarouselContent>
                {products.length > 4 && (
                  <>
                    <CarouselPrevious className="hidden cursor-pointer border-[#dbe3d4] bg-white/95 text-[#3f594a] shadow-md transition-all duration-200 hover:scale-105 hover:border-[#3f594a] hover:bg-[#edf7dc] hover:text-[#293c33] hover:shadow-lg focus-visible:ring-2 focus-visible:ring-[#3f594a] md:flex -left-3.5" />
                    <CarouselNext className="hidden cursor-pointer border-[#dbe3d4] bg-white/95 text-[#3f594a] shadow-md transition-all duration-200 hover:scale-105 hover:border-[#3f594a] hover:bg-[#edf7dc] hover:text-[#293c33] hover:shadow-lg focus-visible:ring-2 focus-visible:ring-[#3f594a] md:flex -right-3.5" />
                  </>
                )}
              </Carousel>
            </div>
          )}
        </div>
      </div>

      {/* Quick View Modal */}
      {quickViewProduct && (
        <QuickViewModal
          key={`${quickViewProduct.id}-${quickViewBuyNow}`}
          product={quickViewProduct}
          isOpen
          buyNowOnSelect={quickViewBuyNow}
          isCompared={compareProducts.some((item) => String(item.id) === String(quickViewProduct.id))}
          compareDisabled={
            !compareProducts.some((item) => String(item.id) === String(quickViewProduct.id)) &&
            (compareProducts.length >= 3 || (!!compareProducts.length && compareProducts[0].productTypeId !== quickViewProduct.productTypeId))
          }
          onCompare={toggleCompare}
          onClose={() => { setQuickViewProduct(null); setQuickViewBuyNow(false); }}
        />
      )}
    </section>
  );
}
