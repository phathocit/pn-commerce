import Link from "next/link";
import Image from "next/image";
import { randomUUID } from "node:crypto";
import { Suspense } from "react";
import type { Metadata } from "next";
import { getAvailableQuantity, getMediaUrl, type ApiProduct, type ProductListQuery, type ProductListResponse, type ApiFacets } from "@/lib/api/products";
import { getCachedProducts } from "@/lib/api/public-cache";
import type { CatalogCardProduct } from "@/lib/catalog-card-product";
import { ErrorRetryCard } from "@/components/shared/error-retry-card";
import { FeaturedProductsSection } from "@/components/shared/featured-products-section";
import { getDisplayVariant } from "@/lib/catalog-card-product";
import { ProductCatalog } from "./product-catalog";
import { ProductSideBanners } from "./product-side-banners";
import { absoluteSiteUrl } from "@/lib/site-url";

function getFilterQuery(params: Record<string, string | string[] | undefined>) {
  const query = new URLSearchParams();
  Object.entries(params)
    .filter(([key]) => key !== "page" && key !== "shuffleSeed")
    .sort(([a], [b]) => a.localeCompare(b))
    .forEach(([key, value]) => {
      if (Array.isArray(value)) value.forEach((item) => query.append(key, item));
      else if (value) query.set(key, value);
    });
  return query.toString();
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}): Promise<Metadata> {
  const resolvedParams = await searchParams;
  const hasFilters = Object.keys(resolvedParams).some(k => k !== 'page' && k !== 'shuffleSeed');
  const page = typeof resolvedParams.page === "string" ? Number(resolvedParams.page) : 1;
  const filterQuery = getFilterQuery(resolvedParams);
  const canonical = hasFilters
    ? absoluteSiteUrl("/san-pham/")
    : absoluteSiteUrl(page > 1 ? `/san-pham/?page=${page}` : "/san-pham/");

  if (hasFilters) {
    return {
      title: "Sản phẩm công nghệ | PNTECH",
      description: "Khám phá thiết bị CNTT, máy chủ, thiết bị mạng, phần mềm bản quyền và dịch vụ Cloud tại PNTECH.",
      robots: {
        index: false,
        follow: true,
      },
      alternates: {
        canonical,
      },
    };
  }

  return {
    title: page > 1 ? `Sản phẩm công nghệ – Trang ${page} | PNTECH` : "Sản phẩm công nghệ | PNTECH",
    description: "Khám phá thiết bị CNTT, máy chủ, thiết bị mạng, phần mềm bản quyền và dịch vụ Cloud tại PNTECH.",
    alternates: {
      canonical,
    },
  };
}

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const resolvedParams = await searchParams;
  const shuffleSeed = typeof resolvedParams.shuffleSeed === "string"
    ? resolvedParams.shuffleSeed.slice(0, 100)
    : randomUUID();
  let apiProducts: ApiProduct[] = [];
  let meta: ProductListResponse["meta"] = { page: 1, limit: 20, total: 0, totalPages: 0 };
  let facets: ApiFacets | undefined;
  let fetchError: string | null = null;

  try {
    const query = Object.fromEntries(
      Object.entries(resolvedParams).map(([key, value]) => [key, Array.isArray(value) ? value.join(",") : value]),
    ) as ProductListQuery;
    query.shuffleSeed = shuffleSeed;
    const res = await getCachedProducts(query);
    apiProducts = res?.data || [];
    meta = res?.meta || meta;
    facets = res?.facets;
  } catch (err: unknown) {
    fetchError =
      (err instanceof Error ? err.message : null) || "Không thể kết nối đến máy chủ danh mục sản phẩm";
  }

  const filterQuery = getFilterQuery(resolvedParams);
  const landingPhrase = undefined;

  if (fetchError) {
    return (
      <main className="min-h-[70vh] bg-vnx-bg py-16">
        <ErrorRetryCard
          title="Lỗi tải danh mục sản phẩm"
          message={`Không thể tải danh sách sản phẩm lúc này (${fetchError}). Vui lòng kiểm tra lại kết nối mạng hoặc thử lại.`}
          backHref="/"
          backLabel="Về trang chủ"
        />
      </main>
    );
  }

  const hasVariantFilters = Boolean(
    resolvedParams.minPrice || resolvedParams.maxPrice ||
    Object.keys(resolvedParams).some((key) => key.startsWith("spec_") || key.startsWith("specRange_")),
  );
  const mappedProducts = apiProducts.map((p) => {
    const matchingVariants = p.matchingVariantIds
      ? p.variants.filter((variant) => p.matchingVariantIds?.includes(variant.id))
      : p.variants;
    const purchasableMatchingVariants = matchingVariants.filter((variant) =>
      variant.pricingMode === "FIXED" && Number(variant.price) > 0 &&
      (variant.inventoryMode === "ORDER_ON_REQUEST" || getAvailableQuantity(variant) > 0),
    );
    const chooseCheapest = (variants: typeof p.variants) => [...variants].sort((a, b) =>
      Number(a.price ?? Number.MAX_SAFE_INTEGER) - Number(b.price ?? Number.MAX_SAFE_INTEGER),
    )[0];
    const selectedVariant = chooseCheapest(purchasableMatchingVariants.length ? purchasableMatchingVariants : matchingVariants);
    const displayVariant = selectedVariant ?? getDisplayVariant(p.variants);
    const price = displayVariant?.price || 0;
    const comparePrice = displayVariant?.comparePrice || undefined;
    const pricingMode =
      displayVariant?.pricingMode || (Number(price) > 0 ? "FIXED" : "CONTACT");
    const variantLabel = displayVariant?.optionValues?.map((option) => `${option.value.option.name}: ${option.value.value}`).join(" · ") || displayVariant?.sku || undefined;
    const availabilityLabel = displayVariant?.pricingMode === "CONTACT"
      ? undefined
      : displayVariant?.inventoryMode === "ORDER_ON_REQUEST"
        ? "Đặt hàng"
        : getAvailableQuantity(displayVariant) > 0
          ? "Còn hàng"
          : "Hết hàng";
    return {
      id: p.id,
      variantId: displayVariant?.id,
      variantLabel: hasVariantFilters && matchingVariants.length === 1 ? variantLabel : undefined,
      matchingVariantCount: hasVariantFilters ? matchingVariants.length : undefined,
      availabilityLabel,
      slug: p.slug,
      name: p.name,
      category: p.categories?.[0]?.category?.name || "Khác",
      brand: p.brand?.name || "Khác",
      productTypeId: p.productType?.id,
      productTypeName: p.productType?.name,
      productSpecifications: p.specifications,
      price: Number(price),
      comparePrice: comparePrice ? Number(comparePrice) : undefined,
      promotionEndsAt: displayVariant?.promotionEndsAt,
      pricingMode,
      images:
        p.images
          ?.map((i) => getMediaUrl(i.storageKey))
          .filter(Boolean) || [],
      shortDescription: p.shortDescription,
      specifications: displayVariant?.specifications,
      variants: p.variants,
      reviewSummary: p.reviewSummary,
    };
  }) satisfies CatalogCardProduct[];

  return (
    <>
    <main className="relative overflow-x-clip">
      <ProductSideBanners />
      <div className="product-page-banner-container mx-auto max-w-[1440px] px-4 pb-0 pt-6 sm:px-6 lg:px-8">
        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-2 text-sm text-slate-500"
        >
          <Link
            className="transition hover:text-vnx-primary cursor-pointer"
            href="/"
          >
            Trang chủ
          </Link>
          <span aria-hidden="true">/</span>
          <span className="font-bold text-slate-800">Sản phẩm</span>
        </nav>

        {/* Section carousel sản phẩm nổi bật */}
        <div className="product-catalog-bleed mb-6">
          <FeaturedProductsSection />
        </div>

        <div id="product-catalog" className="scroll-mt-6" />
        <Suspense fallback={null}>
          <ProductCatalog initialProducts={mappedProducts} meta={meta} facets={facets} shuffleSeed={shuffleSeed} landingPhrase={landingPhrase} />
        </Suspense>

        <section className="mt-16 border-t border-slate-200 pb-12 pt-12 lg:mt-20 lg:pb-16 lg:pt-16">
          <div className="lg:ml-[304px] lg:w-[calc(100%-304px)]">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-vnx-primary">
              PNTECH Việt Nam
            </p>
            <h2 className="mt-3 text-2xl font-bold tracking-[-0.035em] text-vnx-navy sm:text-2xl">
              Sản phẩm công nghệ chính hãng cho cá nhân và doanh nghiệp
            </h2>
            <p className="mt-4 max-w-4xl text-base leading-7 text-slate-600">
              Từ thiết bị cho nhu cầu cá nhân đến hạ tầng công nghệ cho doanh nghiệp,
              PNTECH giúp khách hàng tìm đúng sản phẩm và giải pháp phù hợp với
              cách hệ thống được sử dụng mỗi ngày.
            </p>
            <div className="mt-8 grid gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
              <div className="flex w-full flex-col gap-4 sm:gap-5">
                <figure className="w-[88%] self-start overflow-hidden border border-slate-200 bg-white p-1 shadow-sm">
                  <Image
                    src="/images/tb.png"
                    alt="Máy tính và thiết bị công nghệ"
                    width={680}
                    height={510}
                    sizes="(max-width: 1024px) 80vw, 32vw"
                    className="h-auto w-full object-contain"
                  />
                  <figcaption className="px-3 py-2 text-xs text-slate-500">
                    Thiết bị công nghệ
                  </figcaption>
                </figure>
                <figure className="w-[78%] self-end overflow-hidden border border-slate-200 bg-white p-1 shadow-md">
                  <Image
                    src="/video/home-solution.webp"
                    alt="Danh mục sản phẩm công nghệ"
                    width={680}
                    height={510}
                    sizes="(max-width: 1024px) 70vw, 28vw"
                    className="h-auto w-full object-contain"
                  />
                  <figcaption className="px-3 py-2 text-xs text-slate-500">
                    Giải pháp công nghệ
                  </figcaption>
                </figure>
              </div>
              <div className="space-y-6 text-sm leading-7 text-slate-600">
                <div>
                  <h3 className="text-lg font-bold text-slate-900">
                    Danh mục công nghệ cho nhiều nhu cầu
                  </h3>
                  <p className="mt-2">
                    Khách hàng cá nhân có thể tham khảo laptop, máy tính, màn hình,
                    linh kiện và phụ kiện. Với doanh nghiệp, danh mục còn có máy
                    chủ, thiết bị mạng, lưu trữ, bảo mật và phần mềm bản quyền.
                    Thông tin sản phẩm được sắp xếp theo danh mục và thông số để
                    việc tìm kiếm, so sánh và chọn cấu hình thuận tiện hơn.
                  </p>
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900">
                    Tư vấn theo hiện trạng và ngân sách
                  </h3>
                  <p className="mt-2">
                    Dùng bộ lọc và thông tin chi tiết để thu hẹp lựa chọn theo nhu
                    cầu, thông số và mức giá đang hiển thị.
                  </p>
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900">
                    So sánh trước khi quyết định
                  </h3>
                  <p className="mt-2">
                    Mở trang sản phẩm để xem thông số, hoặc thêm các sản phẩm cùng
                    loại vào công cụ so sánh.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </main>
    </>
  );
}
