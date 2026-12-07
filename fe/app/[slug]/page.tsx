import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import {
  getAvailableQuantity,
  getMediaUrl,
  type ApiVariant,
} from "@/lib/api/products";
import { getCachedProductResolution, getCachedProducts } from "@/lib/api/public-cache";
import { ProductGallery } from "./components/product-gallery";
import { Breadcrumb } from "@/components/shared/breadcrumb";
import { PageContainer } from "@/components/shared/page-container";
import { ProductInfo } from "./components/product-info";
import { ProductDescription } from "./components/product-description";
import { ProductIntroPostsCarousel } from "./components/product-intro-posts-carousel";
import { ProductSpecifications } from "./components/product-specifications";
import { ProductReviews } from "./components/product-reviews";
import { RelatedProductsSidebar } from "./components/related-products-sidebar";
import { RelatedProductsSection } from "./components/related-products-section";
import { RecentlyViewedProducts } from "./components/recently-viewed-products";
import { ErrorRetryCard } from "@/components/shared/error-retry-card";
import { ProductPageProvider } from "./components/product-page-provider";
import { absoluteSiteUrl, SITE_ORIGIN } from "@/lib/site-url";
import { getDisplayVariant } from "@/lib/catalog-card-product";

const SITE_URL = SITE_ORIGIN;

type ProductPageProps = { params: Promise<{ slug: string }> };

export async function generateStaticParams() {
  return [];
}

export async function generateMetadata({
  params,
}: ProductPageProps): Promise<Metadata> {
  const { slug } = await params;
  const resolved = await getCachedProductResolution(slug);
  if (resolved.kind === "REDIRECT") {
    permanentRedirect(resolved.targetPath);
  }
  if (resolved.kind === "NOT_FOUND") {
    notFound();
  }
  if (resolved.kind !== "PRODUCT") {
    return {
      title: "PNTECH - Lỗi kết nối máy chủ ",
      robots: { index: false, follow: false },
    };
  }
  const product = resolved.product;

  const title = product.seoTitle?.trim() || `PNTECH - ${product.name}`;
  const description =
    product.seoDescription?.trim() ||
    product.shortDescription?.trim() ||
    `${product.name} chính hãng${product.brand?.name ? ` ${product.brand.name}` : ""}, tư vấn cấu hình và hỗ trợ kỹ thuật từ PNTECH.`;
  const canonicalUrl = absoluteSiteUrl(`/${product.slug}/`);
  const ogImage = product.images?.[0]?.storageKey
    ? getMediaUrl(product.images[0].storageKey)
    : undefined;

  return {
    title,
    description,
    alternates: { canonical: canonicalUrl },
    openGraph: {
      title,
      description,
      url: canonicalUrl,
      ...(ogImage ? { images: [{ url: ogImage, alt: product.name }] } : {}),
      type: "website",
    },
    robots: { index: true, follow: true },
  };
}

export default async function ProductDetailPage({ params }: ProductPageProps) {
  const { slug } = await params;
  const resolved = await getCachedProductResolution(slug);
  if (resolved.kind === "REDIRECT") {
    permanentRedirect(resolved.targetPath);
  }
  if (resolved.kind === "ERROR") {
    return (
      <main className="min-h-[70vh] bg-vnx-bg py-16">
        <ErrorRetryCard
          title="Lỗi kết nối máy chủ"
          message={`Không thể tải dữ liệu sản phẩm "${slug}". ${resolved.error}`}
          backHref="/san-pham/"
          backLabel="Về danh mục sản phẩm"
        />
      </main>
    );
  }
  if (resolved.kind !== "PRODUCT") {
    notFound();
  }
  const product = resolved.product;

  // Gallery: only real images from API, sorted by sortOrder, preserving alt text
  const galleryImages = (product.images ?? [])
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((img) => ({
      url: getMediaUrl(img.storageKey),
      alt: img.alt || product.name,
    }))
    .filter((img) => Boolean(img.url));

  // Breadcrumb
  const primaryCategory = product.categories?.[0]?.category;
  const breadcrumbItems = [
    { label: "Trang chủ", href: "/" },
    { label: "Sản phẩm", href: "/san-pham" },
    ...(primaryCategory
      ? [
          {
            label: primaryCategory.name,
            href: `/san-pham/?category=${primaryCategory.slug}`,
          },
        ]
      : []),
    { label: product.name },
  ];

  // Similar products share a product type or one of this product's categories.
  const categorySlugs = [...new Set((product.categories ?? []).map(({ category }) => category.slug).filter(Boolean))];
  const similarQueries = [
    ...(product.productType?.slug ? [{ productType: product.productType.slug, limit: 12 }] : []),
    ...categorySlugs.map((category) => ({ category, limit: 12 })),
  ];
  const similarResults = await Promise.all(
    similarQueries.map((query) => getCachedProducts(query).catch(() => null)),
  );
  const similarProducts = [...new Map(
    similarResults
      .flatMap((result) => result?.data ?? [])
      .filter((item) => item.id !== product.id)
      .map((item) => [item.id, item]),
  ).values()].slice(0, 12);

  // JSON-LD — per 07-seo-wordpress-migration.md
  const canonicalUrl = absoluteSiteUrl(`/${product.slug}/`);
  const defaultVariant: ApiVariant | undefined = getDisplayVariant(product.variants);

  const hasFixedPrice =
    defaultVariant?.pricingMode === "FIXED" &&
    defaultVariant.price != null &&
    Number(defaultVariant.price) > 0;

  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: breadcrumbItems
      .filter((item) => "href" in item)
      .map((item, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: item.label,
        item: `${SITE_URL}${"href" in item ? item.href : ""}`,
      })),
  };

  const productJsonLd: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    url: canonicalUrl,
    ...(galleryImages.length > 0 ? { image: galleryImages } : {}),
    ...(defaultVariant?.sku ? { sku: defaultVariant.sku } : {}),
    ...(product.brand
      ? { brand: { "@type": "Brand", name: product.brand.name } }
      : {}),
    ...(product.description ? { description: product.description } : {}),
  };

  if (hasFixedPrice && defaultVariant) {
    const isTracked = defaultVariant.inventoryMode === "TRACKED";
    const stockQty = isTracked
      ? getAvailableQuantity(defaultVariant)
      : null;
    const inStock = !isTracked || (stockQty !== null && stockQty > 0);

    productJsonLd.offers = {
      "@type": "Offer",
      priceCurrency: "VND",
      price: Number(defaultVariant.price),
      availability: inStock
        ? "https://schema.org/InStock"
        : "https://schema.org/OutOfStock",
      url: canonicalUrl,
    };
  }

  return (
    <main className="product-detail-page min-h-screen overflow-x-clip bg-[#f5f6f8] text-[#333]">
      <PageContainer className="pb-16 pt-5">
        <Breadcrumb items={breadcrumbItems} />

        <ProductPageProvider initialVariantId={defaultVariant?.id ?? ""}>
          <section className="mt-5 bg-white p-4 shadow-[0_16px_45px_rgba(15,23,42,0.07)] sm:p-6 lg:p-6">
            <div className="grid gap-6 lg:grid-cols-[1.02fr_0.98fr] lg:gap-8">
              <ProductGallery images={galleryImages} name={product.name} product={product} variants={product.variants ?? []} />
              <ProductInfo product={product} />
            </div>
            <ProductSpecifications product={product} />
          </section>

          {similarProducts.length > 0 && (
            <RelatedProductsSection products={similarProducts} title="Sản phẩm tương tự" />
          )}

          <section className={product.relatedProducts?.length ? "mt-8 grid items-start gap-6 lg:grid-cols-[minmax(0,9fr)_minmax(220px,3fr)]" : "mt-8"}>
            <ProductDescription product={product} />
            {product.relatedProducts && (
              <RelatedProductsSidebar
                products={product.relatedProducts}
                productName={product.name}
                cameraDisplayNote={
                  product.productType?.name.startsWith("Camera") &&
                  product.relatedProducts.some((item) => item.productType?.name === "Màn hình")
                    ? product.productType.name === "Camera HDTVI"
                      ? "Cần đầu ghi DVR hỗ trợ đúng chuẩn tín hiệu camera. Đầu ghi xuất hình qua HDMI/VGA sang màn hình; không kết nối camera trực tiếp vào màn hình."
                      : "Camera IP cần NVR hoặc phần mềm tương thích để hiển thị trên màn hình; màn hình không tự giải mã luồng camera."
                    : undefined
                }
              />
            )}
          </section>

          <ProductIntroPostsCarousel product={product} />
          <ProductReviews slug={product.slug} />
          <RecentlyViewedProducts currentSlug={product.slug} />
        </ProductPageProvider>
      </PageContainer>

      <script
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd).replace(/</g, '\\u003c') }}
        type="application/ld+json"
      />
      <script
        dangerouslySetInnerHTML={{ __html: JSON.stringify(productJsonLd).replace(/</g, '\\u003c') }}
        type="application/ld+json"
      />
    </main>
  );
}
