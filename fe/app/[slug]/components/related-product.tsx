"use client";

import Link from "next/link";
import Image from "next/image";
import { ArrowLeftRight, Check, Plus, ShoppingCart } from "lucide-react";
import { getMediaUrl, type ApiProduct } from "@/lib/api/products";
import { getDisplayVariant, type CatalogCardProduct } from "@/lib/catalog-card-product";
import { useProductComparison } from "@/lib/hooks/use-product-comparison";
import { useCartStore } from "@/store/use-cart-store";
import { useRouter } from "next/navigation";

export function RelatedProduct({ product }: { product: ApiProduct }) {
  const router = useRouter();
  const addItem = useCartStore((state) => state.addItem);
  const [compareProducts, setCompareProducts] = useProductComparison();

  const defaultVariant = getDisplayVariant(product.variants);
  const hasMultipleVariants = product.variants.filter((variant) => variant.status === "ACTIVE").length > 1;

  const isFixed =
    defaultVariant?.pricingMode === "FIXED" &&
    defaultVariant.price != null &&
    Number(defaultVariant.price) > 0;

  const priceNumber = isFixed ? Number(defaultVariant.price) : null;

  const firstImageUrl = product.images?.[0]?.storageKey
    ? getMediaUrl(product.images[0].storageKey)
    : undefined;
  const isCompared = compareProducts.some((item) => String(item.id) === String(product.id));
  const compareDisabled = !isCompared && (
    compareProducts.length >= 3 ||
    (!!compareProducts.length && compareProducts[0].productTypeId !== product.productType?.id)
  );

  function toggleCompare() {
    if (compareDisabled) return;
    const next = isCompared
      ? compareProducts.filter((item) => String(item.id) !== String(product.id))
      : [...compareProducts, {
          id: product.id,
          variantId: defaultVariant?.id,
          name: product.name,
          slug: product.slug,
          brand: product.brand?.name,
          category: product.categories?.[0]?.category?.name,
          productTypeId: product.productType?.id,
          productTypeName: product.productType?.name,
          productSpecifications: product.specifications,
          price: priceNumber ?? 0,
          comparePrice: defaultVariant?.comparePrice != null ? Number(defaultVariant.comparePrice) : null,
          images: firstImageUrl ? [firstImageUrl] : [],
          pricingMode: defaultVariant?.pricingMode ?? "CONTACT",
          variants: product.variants,
        } satisfies CatalogCardProduct];
    setCompareProducts(next);
  }

  return (
    <article className="group relative flex h-full cursor-pointer flex-col overflow-hidden rounded-[4px] border border-slate-200 bg-white transition hover:border-[#a8b7a1] hover:shadow-[0_14px_35px_rgba(63,89,74,0.11)]">
      <Link
        aria-label={`Xem chi tiết sản phẩm ${product.name}`}
        className="absolute inset-0 z-0 rounded-[4px] focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3f594a]"
        href={`/${product.slug}/`}
      />
      <div className="pointer-events-none relative z-10 flex h-full flex-col">
      <div className="relative aspect-[4/3] overflow-hidden bg-slate-100">
        {firstImageUrl ? (
          <Image
            alt={product.name}
            className="object-cover"
            fill
            sizes="(max-width: 640px) 50vw, 25vw"
            src={firstImageUrl}
          />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-50 text-slate-300">
            <span className="mt-2 text-xs font-bold uppercase tracking-widest text-slate-400">
              Chưa có ảnh
            </span>
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col p-4">
        {product.brand?.name && (
          <p className="text-xs font-bold text-[#3f594a]">{product.brand.name}</p>
        )}
        <h3 className="mt-2 line-clamp-2 text-sm font-bold leading-6 text-slate-900">
          {product.name}
        </h3>

        <div className="mt-auto flex items-center justify-between gap-2 pt-4">
          {priceNumber !== null ? (
            <strong className="text-base font-black text-[#d92e24]">
              {new Intl.NumberFormat("vi-VN").format(priceNumber)}&nbsp;₫
            </strong>
          ) : (
            <strong className="text-sm font-black text-[#3f594a]">
              Liên hệ
            </strong>
          )}

          <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            aria-label={isCompared ? `Bỏ ${product.name} khỏi so sánh` : `So sánh ${product.name}`}
            aria-pressed={isCompared}
            title={compareDisabled ? "Chỉ so sánh tối đa 3 sản phẩm cùng loại" : hasMultipleVariants && !isCompared ? "Chọn phiên bản tại trang chi tiết để so sánh" : "So sánh sản phẩm"}
            disabled={compareDisabled}
            className={`pointer-events-auto relative z-10 grid h-10 w-10 place-items-center rounded-md ring-1 ring-inset transition ${isCompared ? "bg-vnx-primary text-white ring-vnx-primary" : compareDisabled ? "cursor-not-allowed bg-slate-100 text-slate-400 ring-slate-200" : "cursor-pointer bg-white text-vnx-primary ring-[#dbe3d4] hover:bg-[#edf7dc]"}`}
            onClick={(event) => { event.preventDefault(); event.stopPropagation(); if (!isCompared && hasMultipleVariants) router.push(`/${product.slug}/`); else toggleCompare(); }}
          >
            {isCompared ? <Check className="h-4 w-4" /> : <ArrowLeftRight className="h-4 w-4" />}
          </button>
          {isFixed && defaultVariant && (
            <button
              aria-label={`Thêm ${product.name} vào giỏ`}
              className="pointer-events-auto relative z-10 grid h-10 w-10 cursor-pointer place-items-center rounded-md bg-[#edf7dc] text-vnx-primary shadow-sm ring-1 ring-inset ring-[#dbe3d4] transition hover:bg-[#e8ece3] hover:ring-[#a8b7a1]"
              onClick={(e) => {
                e.preventDefault();
                void addItem({
                  id: product.id,
                  variantId: defaultVariant.id,
                  name: product.name,
                  slug: product.slug,
                  imageUrl: firstImageUrl,
                  price: priceNumber,
                  sku: defaultVariant.sku,
                }).then((result) => { if (result.code === "ORDER_PRICE_CHANGED") router.refresh(); });
              }}
              type="button"
            >
              <>
                <ShoppingCart className="h-4 w-4" />
                <span className="absolute -right-1 -top-1 grid h-4 w-4 place-items-center rounded-full bg-white text-vnx-primary shadow-sm ring-1 ring-[#e8ece3]">
                  <Plus className="h-3 w-3 stroke-[3]" />
                </span>
              </>
            </button>
          )}
          </div>
        </div>
      </div>
      </div>
    </article>
  );
}
