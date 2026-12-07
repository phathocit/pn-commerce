"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, Check, CreditCard, Minus, Plus, ShoppingCart } from "lucide-react";
import { getAvailableQuantity, getMediaUrl, type ApiProduct, type ApiVariant } from "@/lib/api/products";
import type { CatalogCardProduct } from "@/lib/catalog-card-product";
import { useProductComparison } from "@/lib/hooks/use-product-comparison";
import { useCartStore } from "@/store/use-cart-store";
import { useProductVariant } from "./product-page-provider";
import { setChatProductContext } from "@/features/chat/product-context";
import { PromotionCountdown } from "@/components/shared/promotion-countdown";
import { WishlistButton } from "@/components/shared/wishlist-button";

export function ProductCompareButton({ product, variants, compact = false }: {
  product: ApiProduct;
  variants: ApiVariant[];
  compact?: boolean;
}) {
  const { variantId } = useProductVariant();
  const [compareProducts, setCompareProducts] = useProductComparison();
  const selectedVariant = variants.find((variant) => variant.id === variantId) ?? variants[0];
  const compared = compareProducts.some((item) => String(item.id) === String(product.id));
  const disabled = !compared && (
    compareProducts.length >= 3 ||
    (!!compareProducts.length && compareProducts[0].productTypeId !== product.productType?.id)
  );

  function toggleCompare() {
    if (disabled) return;
    const variantLabel = selectedVariant?.optionValues?.length
      ? selectedVariant.optionValues.map((ov) => `${ov.value.option.name}: ${ov.value.value}`).join(" · ")
      : selectedVariant?.sku ?? undefined;
    const price = selectedVariant?.pricingMode === "FIXED" && selectedVariant.price != null
      ? Number(selectedVariant.price)
      : 0;
    const comparePrice = selectedVariant?.comparePrice != null ? Number(selectedVariant.comparePrice) : null;
    const next = compared
      ? compareProducts.filter((item) => String(item.id) !== String(product.id))
      : [...compareProducts, {
          id: product.id,
          variantId: selectedVariant?.id,
          variantLabel,
          name: product.name,
          slug: product.slug,
          brand: product.brand?.name,
          category: product.categories?.[0]?.category?.name,
          productTypeId: product.productType?.id,
          productTypeName: product.productType?.name,
          price,
          comparePrice,
          promotionEndsAt: selectedVariant?.promotionEndsAt,
          images: product.images?.[0]?.storageKey ? [getMediaUrl(product.images[0].storageKey)] : [],
          pricingMode: selectedVariant?.pricingMode,
          variants,
        } satisfies CatalogCardProduct];
    setCompareProducts(next);
  }

  return <button
    type="button"
    aria-label={compared ? "Bỏ sản phẩm khỏi so sánh" : "Thêm sản phẩm vào so sánh"}
    aria-pressed={compared}
    disabled={disabled}
    onClick={toggleCompare}
    className={`cursor-pointer shrink-0 border transition disabled:cursor-not-allowed ${compact ? "flex h-9 w-[104px] items-center justify-center gap-2 rounded-[3px] border-slate-200 bg-white/95 px-2 text-[#3f594a] shadow-sm hover:bg-white" : "flex h-10 w-full items-center justify-center gap-1 rounded-[3px] px-1 text-xs font-semibold sm:mt-3 sm:gap-2 sm:rounded-none sm:px-2 sm:text-sm"} ${compared ? "border-[#3f594a] bg-[#edf7dc] text-[#3f594a]" : disabled ? "border-slate-200 bg-slate-100 text-slate-400" : compact ? "" : "border-[#dbe3d4] bg-white text-[#3f594a] hover:bg-[#edf7dc]"}`}
    title={disabled ? "Chỉ so sánh tối đa 3 sản phẩm cùng loại" : compared ? "Bỏ khỏi so sánh" : "Thêm vào so sánh"}
  >
    {compared ? <Check aria-hidden="true" className="h-4 w-4 shrink-0" /> : <ArrowLeftRight aria-hidden="true" className="h-4 w-4 shrink-0" />}
    {compact ? <span className="text-xs font-semibold leading-none">So sánh</span> : compared ? "Đã chọn so sánh" : "Thêm vào so sánh"}
  </button>;
}

export function ProductImageUtilityButtons({ product, variants }: { product: ApiProduct; variants: ApiVariant[] }) {
  const { variantId } = useProductVariant();
  const selectedVariant = variants.find((variant) => variant.id === variantId) ?? variants[0];

  return <div className="absolute left-3 top-[44px] z-10 hidden flex-col items-start gap-2 lg:flex">
    <ProductCompareButton compact product={product} variants={variants} />
    <WishlistButton
      productId={product.id}
      productName={product.name}
      variantId={selectedVariant?.id}
      showLabel
      displayLabel="Yêu thích"
      className="flex h-9 w-[104px] shrink-0 cursor-pointer items-center justify-center gap-2 rounded-[3px] border border-slate-200 bg-white/95 px-2 text-slate-600 shadow-sm hover:bg-white hover:text-rose-600 disabled:cursor-wait disabled:opacity-60 [&>span]:ml-0 [&>span]:text-xs [&>span]:font-semibold [&>span]:leading-none"
    />
  </div>;
}

interface ProductActionsProps {
  product: ApiProduct;
  variants: ApiVariant[];
}

export function ProductActions({ product, variants }: ProductActionsProps) {
  const { variantId: selectedVariantId, setVariantId: setSelectedVariantId } = useProductVariant();

  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [expiredPromotionKey, setExpiredPromotionKey] = useState<string | null>(null);

  const addItem = useCartStore((state) => state.addItem);
  const prepareBuyNow = useCartStore((state) => state.prepareBuyNow);
  const router = useRouter();

  const selectedVariant =
    variants.find((v) => v.id === selectedVariantId) ?? variants[0];
  const promotionKey = `${selectedVariant?.id ?? ""}:${selectedVariant?.promotionEndsAt ?? ""}`;
  const promotionExpired = expiredPromotionKey === promotionKey;
  const selectedVariantContextId = selectedVariant?.id ?? null;
  const selectedVariantLabel = selectedVariant?.optionValues?.length
    ? selectedVariant.optionValues.map((ov) => `${ov.value.option.name}: ${ov.value.value}`).join(" · ")
    : selectedVariant?.sku ?? null;
  const productImageKey = product.images?.[0]?.storageKey ?? null;

  useEffect(() => {
    setChatProductContext({
      id: product.id,
      name: product.name,
      slug: product.slug,
      imageStorageKey: productImageKey,
      variantId: selectedVariantContextId,
      variantLabel: selectedVariantLabel,
    });
    return () => setChatProductContext(null);
  }, [product.id, product.name, product.slug, productImageKey, selectedVariantContextId, selectedVariantLabel]);

  const isFixed =
    selectedVariant?.pricingMode === "FIXED" &&
    selectedVariant.price != null &&
    Number(selectedVariant.price) > 0;

  const salePrice = isFixed ? Number(selectedVariant.price) : null;
  const comparePrice = selectedVariant?.comparePrice != null ? Number(selectedVariant.comparePrice) : null;
  const priceNumber = promotionExpired && comparePrice != null ? comparePrice : salePrice;
  const discountPercent = salePrice != null && comparePrice != null && comparePrice > salePrice
    ? Math.round((comparePrice - salePrice) * 100 / comparePrice)
    : null;

  const isTracked = selectedVariant?.inventoryMode === "TRACKED";
  const stock = isTracked
    ? getAvailableQuantity(selectedVariant)
    : null;
  const inStock = !isTracked || (stock !== null && stock > 0);
  const withinAvailableStock = !isTracked || (stock !== null && quantity <= stock);

  async function handleAddToCart() {
    if (!selectedVariant || !isFixed || priceNumber === null || !withinAvailableStock || isSubmitting) return;

    setIsSubmitting(true);
    setErrorMessage(null);

    const firstImage = product.images?.[0]?.storageKey
      ? getMediaUrl(product.images[0].storageKey)
      : undefined;

    const variantName =
      selectedVariant.optionValues && selectedVariant.optionValues.length > 0
        ? selectedVariant.optionValues
            .map((ov) => `${ov.value.option.name}: ${ov.value.value}`)
            .join(" - ")
        : selectedVariant.sku ?? null;

    const res = await addItem(
      {
        id: product.id,
        variantId: selectedVariant.id,
        name: product.name,
        slug: product.slug,
        imageUrl: firstImage,
        price: priceNumber,
        sku: selectedVariant.sku,
        variantName,
      },
      quantity,
    );

    setIsSubmitting(false);

    if (res.success) {
      setAdded(true);
      setErrorMessage(null);
      window.setTimeout(() => setAdded(false), 2500);
    } else {
      if (res.code === "ORDER_PRICE_CHANGED") {
        setExpiredPromotionKey(promotionKey);
        router.refresh();
      }
      setErrorMessage(res.message || "Không thể thêm sản phẩm vào giỏ hàng");
      window.setTimeout(() => setErrorMessage(null), 5000);
    }
  }

  async function handleBuyNow() {
    if (!selectedVariant || !isFixed || priceNumber === null || !withinAvailableStock || isSubmitting) return;
    setIsSubmitting(true);
    setErrorMessage(null);

    const imageUrl = product.images?.[0]?.storageKey
      ? getMediaUrl(product.images[0].storageKey)
      : undefined;
    const variantName = selectedVariant.optionValues?.length
      ? selectedVariant.optionValues.map((ov) => `${ov.value.option.name}: ${ov.value.value}`).join(" - ")
      : selectedVariant.sku ?? null;
    const result = await prepareBuyNow({
      id: product.id,
      variantId: selectedVariant.id,
      name: product.name,
      slug: product.slug,
      imageUrl,
      price: priceNumber,
      sku: selectedVariant.sku,
      variantName,
    });

    if (!result.success) {
      if (result.code === "ORDER_PRICE_CHANGED") {
        setExpiredPromotionKey(promotionKey);
        router.refresh();
      }
      setIsSubmitting(false);
      setErrorMessage(result.message || "Không thể chuẩn bị giỏ hàng");
      return;
    }
    setIsSubmitting(false);
    router.push("/gio-hang/");
  }

  return (
    <div className="mt-3">
      {/* Variant Selector (if more than 1 active variant) */}
      {variants.length > 1 && (
        <div className="mb-3 border-b border-slate-200 pb-2">
          <label className="text-xs font-black uppercase tracking-[0.1em] text-slate-500">
            Tùy chọn phiên bản
          </label>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {variants.map((v, idx) => {
              const label =
                v.optionValues && v.optionValues.length > 0
                  ? v.optionValues
                      .map((ov) => `${ov.value.option.name}: ${ov.value.value}`)
                      .join(" - ")
                  : v.sku
                    ? `SKU: ${v.sku}`
                    : `Phiên bản #${idx + 1}`;

              const isSelected = v.id === (selectedVariant?.id ?? "");

              return (
                <button
                  aria-pressed={isSelected}
                  className={`rounded border px-3 py-1.5 text-sm font-semibold transition ${
                    isSelected
                      ? "border-[#3f594a] bg-[#edf7dc]/50 text-[#3f594a] shadow-sm"
                      : "border-slate-300 bg-white text-slate-700 hover:border-slate-400"
                  }`}
                  key={v.id}
                  onClick={() => {
                    setSelectedVariantId(v.id);
                    setQuantity(1);
                  }}
                  type="button"
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* SKU & Inventory Status */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-slate-500">
        {selectedVariant?.sku && (
          <span>
            Mã sản phẩm:{" "}
            <strong className="text-slate-800">{selectedVariant.sku}</strong>
          </span>
        )}
        <span>
          Tình trạng:{" "}
          <strong
            className={
              inStock ? "text-emerald-700 font-bold" : "text-amber-700 font-bold"
            }
          >
            {isTracked
              ? inStock
                ? `Còn hàng (${stock})`
                : "Tạm hết hàng"
              : "Sẵn sàng cung cấp"}
          </strong>
        </span>
      </div>

      {/* Pricing display */}
      <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        {isFixed && priceNumber !== null ? (
          <>
            <span className="text-3xl font-black tracking-tight text-[#d92e24] [-webkit-text-stroke:0.35px_currentColor] sm:text-4xl lg:text-3xl">
              {new Intl.NumberFormat("vi-VN").format(priceNumber)}&nbsp;₫
            </span>
            {comparePrice != null && comparePrice > priceNumber && <>
              <del className="text-sm font-medium text-slate-400">{new Intl.NumberFormat("vi-VN").format(comparePrice)} ₫</del>
              <span className="rounded-[2px] bg-red-50 px-1.5 py-0.5 text-xs font-bold text-red-700">-{discountPercent}%</span>
            </>}
            <span className="text-xs font-semibold text-slate-400">
              (Giá chưa bao gồm VAT)
            </span>
            {!promotionExpired && salePrice != null && comparePrice != null && comparePrice > salePrice && <PromotionCountdown endsAt={selectedVariant?.promotionEndsAt} onExpire={() => { setExpiredPromotionKey(promotionKey); router.refresh(); }} />}
          </>
        ) : (
          <div className="flex flex-col">
            <span className="text-2xl font-black text-[#3f594a] sm:text-3xl">
              Liên hệ
            </span>
            <span className="text-xs text-slate-500">
              Báo giá theo số lượng hoặc giải pháp dự án
            </span>
          </div>
        )}
      </div>

      {/* Action Controls */}
      <div className="mt-3 flex flex-col">
        {isFixed ? (
          <div className="order-1 grid grid-cols-2 gap-2 sm:flex sm:flex-col sm:gap-3 md:flex-row">
            <div className="col-span-2 flex h-9 w-fit items-center justify-between rounded-[3px] border border-slate-300 bg-white sm:col-span-1 sm:h-11 sm:w-full sm:rounded-none md:w-36">
              <button
                aria-label="Giảm số lượng"
                className="grid h-full w-9 cursor-pointer place-items-center text-slate-600 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 sm:w-10"
                disabled={quantity <= 1}
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                type="button"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="w-7 text-center text-sm font-black text-slate-900 sm:w-auto">
                {quantity}
              </span>
              <button
                aria-label="Tăng số lượng"
                className="grid h-full w-9 cursor-pointer place-items-center text-slate-600 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 sm:w-10"
                disabled={Boolean(isTracked && stock !== null && quantity >= stock)}
                onClick={() => setQuantity((q) => q + 1)}
                type="button"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>

            <button
              className="flex h-10 w-full cursor-pointer items-center justify-center gap-1 rounded-[3px] bg-[#3f594a] px-2 text-xs font-black uppercase tracking-[0.02em] text-white transition hover:bg-[#34483c] disabled:cursor-not-allowed disabled:opacity-60 sm:h-11 sm:gap-2 sm:rounded-none sm:px-4 sm:text-sm sm:tracking-[0.04em] md:flex-1 md:px-6"
              disabled={isSubmitting || !withinAvailableStock}
              onClick={handleAddToCart}
              type="button"
            >
              {isSubmitting ? (
                <>
                  <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  <span className="sm:hidden">Đang xử lý</span><span className="hidden sm:inline">Đang kiểm tra...</span>
                </>
              ) : added ? (
                <>
                  <Check className="h-5 w-5" /> <span className="sm:hidden">Đã thêm</span><span className="hidden sm:inline">Đã thêm vào giỏ</span>
                </>
              ) : (
                <>
                  <ShoppingCart className="h-4 w-4 shrink-0" /> <span className="sm:hidden">Thêm giỏ</span><span className="hidden sm:inline">Thêm vào giỏ hàng</span>
                </>
              )}
            </button>
            <button
              className="flex h-10 w-full cursor-pointer items-center justify-center gap-1 rounded-[3px] border border-[#3f594a] bg-white px-2 text-xs font-black uppercase tracking-[0.02em] text-[#3f594a] transition hover:bg-[#edf7dc] disabled:cursor-not-allowed disabled:opacity-60 sm:h-11 sm:gap-2 sm:rounded-none sm:px-4 sm:text-sm sm:tracking-[0.04em] md:flex-1 md:px-6"
              disabled={isSubmitting || !withinAvailableStock}
              onClick={handleBuyNow}
              type="button"
            >
              <CreditCard className="h-4 w-4 shrink-0" /> Mua ngay
            </button>
          </div>
        ) : (
          <div className="order-1 rounded border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600 md:flex-1">
            Giá sản phẩm đang được cập nhật.
          </div>
        )}

        <div className="order-2 mt-3 grid grid-cols-2 gap-2 sm:block lg:hidden">
          <ProductCompareButton product={product} variants={variants} />
          <WishlistButton
            productId={product.id}
            productName={product.name}
            variantId={selectedVariant?.id}
            showLabel
            className="flex h-10 w-full cursor-pointer items-center justify-center gap-1 rounded-[3px] border border-slate-200 bg-white px-1 text-xs font-semibold text-slate-700 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 disabled:cursor-wait disabled:opacity-60 sm:mt-3 sm:gap-2 sm:rounded-none sm:px-2 sm:text-sm [&>span]:min-w-0 [&>span]:truncate"
          />
        </div>

        {errorMessage && (
          <div className="order-4 mt-3 rounded border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
            {errorMessage}
          </div>
        )}

        <p
          aria-live="polite"
          className={`order-5 mt-3 text-xs font-medium transition ${
            added ? "text-emerald-600 font-bold" : "text-slate-500"
          }`}
        >
          {added
            ? `${quantity} × ${product.name} đã được thêm vào giỏ hàng!`
            : isFixed
              ? "Cam kết sản phẩm chính hãng, đầy đủ hóa đơn chứng từ."
              : "Hỗ trợ khảo sát, tư vấn giải pháp phần cứng & cấu hình theo yêu cầu."}
        </p>
      </div>
    </div>
  );
}
