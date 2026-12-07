"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import Link from "next/link";
import {
  X,
  ShoppingCart,
  Check,
  Plus,
  Minus,
  ExternalLink,
  ShieldCheck,
  Truck,
  ImageIcon,
  ArrowLeftRight,
  ChevronDown,
} from "lucide-react";
import { formatPrice, type CatalogCardProduct } from "@/lib/catalog-card-product";
import { getAvailableQuantity } from "@/lib/api/products";
import { useCartStore } from "@/store/use-cart-store";
import { useRouter } from "next/navigation";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { PromotionCountdown } from "@/components/shared/promotion-countdown";
import { WishlistButton } from "@/components/shared/wishlist-button";

interface QuickViewModalProps {
  product: CatalogCardProduct | null;
  isOpen: boolean;
  buyNowOnSelect?: boolean;
  onCompare?: (product: CatalogCardProduct) => void;
  isCompared?: boolean;
  compareDisabled?: boolean;
  onClose: () => void;
}

function variantSpecificationSummary(variant: NonNullable<CatalogCardProduct["variants"]>[number]) {
  return (variant.specifications ?? []).flatMap((specification) => {
    let value = "";
    if (specification.selectOption?.label) value = specification.selectOption.label;
    else if (specification.optionValues?.length) value = specification.optionValues.map((item) => item.specificationOption.label).filter(Boolean).join(", ");
    else if (specification.valueText) value = specification.valueText;
    else if (specification.valueNumber != null) value = `${specification.valueNumber}${specification.definition.unit ? ` ${specification.definition.unit}` : ""}`;
    else if (specification.valueBoolean != null) value = specification.valueBoolean ? "Có" : "Không";
    return value ? [`${specification.definition.label}: ${value}`] : [];
  });
}

export function QuickViewModal({
  product,
  isOpen,
  buyNowOnSelect = false,
  onCompare,
  isCompared = false,
  compareDisabled = false,
  onClose,
}: QuickViewModalProps) {
  const router = useRouter();
  const addItem = useCartStore((state) => state.addItem);
  const prepareBuyNow = useCartStore((state) => state.prepareBuyNow);

  const mounted = useHydrated();
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(() => product?.variantId ?? null);
  const [quantity, setQuantity] = useState(1);
  const [isAdding, setIsAdding] = useState(false);
  const [added, setAdded] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [expiredPromotionKey, setExpiredPromotionKey] = useState<string | null>(null);
  const [canScrollDown, setCanScrollDown] = useState(false);
  const modalBodyRef = useRef<HTMLDivElement>(null);
  const modalContentRef = useRef<HTMLDivElement>(null);

  // Handle ESC key to close
  useEffect(() => {
    if (!isOpen) return;

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || !mounted) return;
    const body = modalBodyRef.current;
    const content = modalContentRef.current;
    if (!body || !content) return;

    const updateScrollHint = () => {
      setCanScrollDown(body.scrollHeight > body.clientHeight + 1 && body.scrollTop + body.clientHeight < body.scrollHeight - 8);
    };
    updateScrollHint();
    body.addEventListener("scroll", updateScrollHint, { passive: true });
    const observer = new ResizeObserver(updateScrollHint);
    observer.observe(body);
    observer.observe(content);
    return () => {
      body.removeEventListener("scroll", updateScrollHint);
      observer.disconnect();
    };
  }, [isOpen, mounted, product]);

  // Lock body scroll
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen]);

  if (!mounted || !isOpen || !product) return null;

  const activeVariants = product.variants?.filter((variant) => variant.status === "ACTIVE") ?? [];
  const selectedVariant = activeVariants.find((variant) => variant.id === selectedVariantId);
  const promotionKey = `${selectedVariant?.id ?? product.id}:${selectedVariant?.promotionEndsAt ?? ""}`;
  const promotionExpired = expiredPromotionKey === promotionKey;
  const needsVariantChoice = buyNowOnSelect && activeVariants.length > 1 && !selectedVariant;
  const salePrice = selectedVariant?.price != null ? Number(selectedVariant.price) : product.price;
  const selectedComparePrice = selectedVariant?.comparePrice != null
    ? Number(selectedVariant.comparePrice)
    : product.comparePrice;
  const selectedPrice = promotionExpired && selectedComparePrice ? Number(selectedComparePrice) : salePrice;
  const selectedPricingMode = selectedVariant?.pricingMode ?? (needsVariantChoice && activeVariants.some((variant) => variant.pricingMode === "FIXED") ? "FIXED" : product.pricingMode);
  const selectedInventory = selectedVariant ? getAvailableQuantity(selectedVariant) : undefined;
  const isOutOfStock = selectedVariant?.inventoryMode === "TRACKED" && (selectedInventory ?? 0) <= 0;
  const exceedsSelectedInventory = selectedVariant?.inventoryMode === "TRACKED" && quantity > (selectedInventory ?? 0);
  const isContact = selectedPricingMode === "CONTACT" || !(selectedPrice && Number(selectedPrice) > 0);
  const isDiscounted =
    !promotionExpired && !isContact &&
    selectedComparePrice &&
    Number(selectedComparePrice) > Number(selectedPrice);
  const discountPercent = isDiscounted
    ? Math.round(
        ((Number(selectedComparePrice) - Number(selectedPrice)) /
          Number(selectedComparePrice)) *
          100,
      )
    : 0;
  const comparisonProduct: CatalogCardProduct = selectedVariant ? {
    ...product,
    variantId: selectedVariant.id,
    variantLabel: selectedVariant.optionValues?.map((item) => `${item.value.option.name}: ${item.value.value}`).join(" · ") || selectedVariant.sku || undefined,
    price: selectedVariant.pricingMode === "FIXED" ? Number(selectedPrice) || 0 : 0,
    comparePrice: selectedComparePrice != null ? Number(selectedComparePrice) : null,
    promotionEndsAt: selectedVariant.promotionEndsAt,
    pricingMode: selectedVariant.pricingMode,
    specifications: selectedVariant.specifications,
  } : product;

  const images = product.images && product.images.length > 0 ? product.images : [];
  const safeSelectedImageIndex = images.length ? Math.min(selectedImageIndex, images.length - 1) : 0;
  const currentImage = images[safeSelectedImageIndex] || images[0];

  const handleAddToCart = async (andCheckout: boolean = false, variant = selectedVariant) => {
    const targetIsContact = variant
      ? variant.pricingMode === "CONTACT" || !(Number(variant.price) > 0)
      : isContact;
    const targetStock = getAvailableQuantity(variant);
    const targetIsOutOfStock = variant?.inventoryMode === "TRACKED" && targetStock <= 0;
    if (targetIsContact || targetIsOutOfStock || (variant?.inventoryMode === "TRACKED" && quantity > targetStock) || isAdding || (activeVariants.length > 1 && !variant)) return;

    setIsAdding(true);
    setErrorMessage(null);

    const variantId = variant?.id || product.variantId || String(product.id);
    const price = variant?.price != null ? Number(variant.price) : product.price;
    const cartProduct = {
      id: String(product.id),
      variantId,
      name: product.name,
      slug: product.slug,
      imageUrl: currentImage,
      price,
      sku: variant?.sku,
      variantName: variant?.optionValues?.map((option) => `${option.value.option.name}: ${option.value.value}`).join(" · ") || null,
    };
    const res = andCheckout
      ? await prepareBuyNow(cartProduct)
      : await addItem(cartProduct, quantity);

    setIsAdding(false);

    if (res.success) {
      setAdded(true);
      if (andCheckout) {
        onClose();
        router.push("/gio-hang/");
      } else {
        setTimeout(() => setAdded(false), 2000);
      }
    } else {
      if (res.code === "ORDER_PRICE_CHANGED") {
        setExpiredPromotionKey(promotionKey);
        router.refresh();
      }
      setErrorMessage(res.message || "Không thể thêm sản phẩm vào giỏ hàng");
      setTimeout(() => setErrorMessage(null), 4000);
    }
  };

  const handleSelectVariant = (variant: NonNullable<CatalogCardProduct["variants"]>[number]) => {
    setSelectedVariantId(variant.id);
    setErrorMessage(null);
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-view-title"
      className="fixed inset-0 z-[9999] flex items-center justify-center p-2 sm:p-4 md:p-6"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity animate-in fade-in duration-200"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Modal Dialog Content - bo góc 2px đồng bộ */}
      <div
        className="site-container relative z-10 flex max-h-[85dvh] w-[92vw] max-w-4xl flex-col overflow-hidden rounded-[2px] bg-white shadow-2xl ring-1 ring-slate-900/10 animate-in zoom-in-95 duration-200 sm:max-h-[92vh] sm:w-full"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header / Close button */}
        <div className="absolute right-3.5 top-3.5 z-20">
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cửa sổ"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-[2px] bg-slate-100 text-slate-500 transition hover:bg-slate-200 hover:text-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div ref={modalBodyRef} className="min-h-0 overflow-y-auto overscroll-contain p-3 sm:p-7 md:p-8">
          <div ref={modalContentRef} className="grid gap-4 sm:gap-8 md:grid-cols-2">
            {/* Left Column: Image Preview + Gallery */}
            <div className="flex flex-col gap-3">
              <div className="relative aspect-video max-h-[24dvh] w-full overflow-hidden rounded-[2px] border border-slate-200 bg-slate-50 p-2 sm:aspect-square sm:max-h-none sm:p-4">
                {isDiscounted && (
                  <span className="absolute left-3 top-3 z-10 rounded-[2px] bg-red-600 px-2 py-0.5 text-xs font-bold text-white shadow-xs">
                    -{discountPercent}%
                  </span>
                )}
                <div className="absolute bottom-2 left-2 z-10 flex max-w-[calc(100%-1rem)] flex-wrap gap-1 sm:hidden">
                  {product.brand && <span className="max-w-full truncate rounded-[2px] bg-white/95 px-2 py-1 text-xs font-bold uppercase text-vnx-primary shadow-sm">{product.brand}</span>}
                  {product.category && <span className="max-w-full truncate rounded-[2px] bg-white/95 px-2 py-1 text-xs font-medium text-slate-700 shadow-sm">{product.category}</span>}
                </div>
                {currentImage ? (
                  <Image
                    src={currentImage}
                    alt={product.name}
                    fill
                    sizes="(max-width: 768px) 100vw, 50vw"
                        className="object-contain p-1 transition-transform duration-300 hover:scale-105 sm:p-2"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center text-slate-300">
                    <ImageIcon className="h-16 w-16 stroke-[1.5]" />
                    <span className="mt-2 text-xs font-bold uppercase tracking-widest text-slate-400">
                      Chưa có hình ảnh
                    </span>
                  </div>
                )}
              </div>

              {/* Thumbnails if > 1 image */}
              {images.length > 1 && (
                <div className="flex items-center gap-2 overflow-x-auto py-1">
                  {images.map((img, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setSelectedImageIndex(idx)}
                      className={`relative h-12 w-12 shrink-0 cursor-pointer overflow-hidden rounded-[2px] border-2 p-1 transition sm:h-16 sm:w-16 ${
                        selectedImageIndex === idx
                          ? "border-vnx-primary shadow-xs"
                          : "border-slate-200 opacity-70 hover:opacity-100"
                      }`}
                    >
                      <Image
                        src={img}
                        alt={`Ảnh thu nhỏ ${idx + 1}`}
                        fill
                        className="object-contain p-0.5"
                      />
                    </button>
                  ))}
                </div>
              )}

              {/* Quality / Service commitments */}
              <div className="mt-1 hidden grid-cols-2 gap-2 text-xs text-slate-600 sm:mt-2 sm:grid">
                <div className="flex items-center gap-1.5 rounded-[2px] border border-slate-100 bg-slate-50 p-2">
                  <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                  <span>Cam kết chính hãng 100%</span>
                </div>
                <div className="flex items-center gap-1.5 rounded-[2px] border border-slate-100 bg-slate-50 p-2">
                  <Truck className="h-4 w-4 text-vnx-primary shrink-0" />
                  <span>Giao hàng toàn quốc</span>
                </div>
              </div>
            </div>

            {/* Right Column: Information & Actions */}
            <div className="flex flex-col">
              {/* Category & Brand */}
              <div className="hidden flex-wrap items-center gap-2 text-xs sm:flex">
                {product.brand && (
                  <span className="rounded-[2px] bg-blue-50 px-2.5 py-0.5 font-bold uppercase tracking-wide text-vnx-primary">
                    {product.brand}
                  </span>
                )}
                {product.category && (
                  <span className="rounded-[2px] bg-slate-100 px-2.5 py-0.5 font-medium text-slate-600">
                    {product.category}
                  </span>
                )}
              </div>

              {/* Title */}
              <h2
                id="quick-view-title"
                className="mt-1.5 text-lg font-bold leading-snug text-slate-900 sm:mt-2.5 sm:text-xl md:text-2xl"
              >
                <Link
                  href={`/${product.slug}/`}
                  onClick={onClose}
                  className="transition hover:text-vnx-primary"
                >
                  {product.name}
                </Link>
              </h2>

              {activeVariants.length > 1 && (
                <fieldset className="mt-2 space-y-2 sm:mt-4">
                  <legend className="text-xs font-bold text-slate-700">Chọn phiên bản</legend>
                  <div className="grid grid-cols-2 gap-2">
                    {activeVariants.map((variant) => {
                      const label = variant.optionValues?.map((option) => `${option.value.option.name}: ${option.value.value}`).join(" · ") || variant.sku || "Phiên bản mặc định";
                      const specificationLines = variantSpecificationSummary(variant);
                      const stock = getAvailableQuantity(variant);
                      const unavailable = variant.pricingMode === "CONTACT" || (variant.inventoryMode === "TRACKED" && stock <= 0);
                      const selected = variant.id === selectedVariantId;
                      return (
                        <button
                          key={variant.id}
                          type="button"
                          onClick={() => handleSelectVariant(variant)}
                          aria-pressed={selected}
                          className={`rounded-[2px] border p-2.5 text-left transition cursor-pointer ${selected ? "border-vnx-primary bg-blue-50 ring-1 ring-vnx-primary/20" : "border-slate-200 hover:border-vnx-primary/50"}`}
                        >
                          <span className="block text-xs font-bold text-slate-800">{label}</span>
                          {specificationLines.length > 0 && <span className="mt-1 grid gap-0.5 text-xs leading-4 text-slate-500">{specificationLines.map((line) => <span key={line} className="line-clamp-1">{line}</span>)}</span>}
                          <span className="mt-1 block text-xs font-semibold text-vnx-primary">
                            {variant.pricingMode === "CONTACT" ? "Liên hệ" : formatPrice(Number(variant.price || 0))}
                          </span>
                          <span className={`mt-0.5 block text-xs ${unavailable ? "text-slate-400" : "text-emerald-700"}`}>
                            {variant.pricingMode === "CONTACT" ? "Cần tư vấn" : variant.inventoryMode === "ORDER_ON_REQUEST" ? "Đặt hàng theo yêu cầu" : stock > 0 ? `Tình trạng: Còn hàng (${stock})` : "Tình trạng: Tạm hết hàng"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {buyNowOnSelect && <p className="text-xs text-slate-500">Chọn phiên bản rồi bấm “Mua ngay” để tiếp tục.</p>}
                </fieldset>
              )}

              {/* Price section */}
              <div className="mt-1 rounded-[2px] border border-slate-100 bg-slate-50/80 p-1.5 sm:mt-4 sm:p-4">
                {needsVariantChoice ? (
                  <span className="text-sm font-semibold text-slate-600">Chọn phiên bản để xem giá và tồn kho</span>
                ) : isContact ? (
                  <div>
                    <span className="text-xl font-black text-vnx-primary sm:text-2xl">
                      Liên hệ
                    </span>
                    <p className="mt-0.5 text-xs text-slate-500 sm:mt-1">
                      Báo giá dự án hoặc cấu hình tùy chọn theo yêu cầu
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-baseline gap-1.5 sm:gap-2.5">
                    <span className="text-xl font-black text-red-600 sm:text-3xl">
                      {formatPrice(Number(selectedPrice))}
                    </span>
                    {isDiscounted && (
                      <del className="text-sm font-medium text-slate-400">
                        {formatPrice(Number(selectedComparePrice))}
                      </del>
                    )}
                    <span className="text-xs font-medium text-slate-400">
                      (Chưa bao gồm VAT)
                    </span>
                    {isDiscounted && <PromotionCountdown endsAt={selectedVariant?.promotionEndsAt} onExpire={() => { setExpiredPromotionKey(promotionKey); router.refresh(); }} />}
                  </div>
                )}
              </div>

              {/* Short Description */}
              {product.shortDescription && (
                <div className="mt-2 whitespace-pre-line text-xs leading-relaxed text-slate-600 line-clamp-3 sm:mt-4 sm:text-sm">
                  {product.shortDescription}
                </div>
              )}

              {/* Actions Section - Đồng bộ màu xanh thương hiệu & bo góc 2px */}
              <div className="mt-3 border-t border-slate-100 pt-2.5 sm:mt-6 sm:pt-4">
                {!isContact ? (
                  <div className="space-y-2.5 sm:space-y-4">
                    {/* Quantity Row */}
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Số lượng:
                      </span>
                      <div className="flex h-8 items-center rounded-[2px] border border-slate-300 bg-white sm:h-11">
                        <button
                          type="button"
                          onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                          disabled={quantity <= 1}
                          className="flex h-8 w-8 cursor-pointer items-center justify-center text-slate-600 transition hover:bg-slate-100 disabled:opacity-40 sm:h-11 sm:w-11"
                          aria-label="Giảm"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="w-7 text-center text-xs font-bold text-slate-800 sm:w-10 sm:text-sm">
                          {quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => setQuantity((q) => q + 1)}
                          disabled={selectedVariant?.inventoryMode === "TRACKED" && quantity >= (selectedInventory ?? 0)}
                          className="flex h-8 w-8 cursor-pointer items-center justify-center text-slate-600 transition hover:bg-slate-100 sm:h-11 sm:w-11"
                          aria-label="Tăng"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Action buttons - Đồng bộ màu PNTECH (Primary Blue + Dark Navy/Outlined) */}
                    <div className="grid grid-cols-2 gap-2.5">
                      {/* Nút Thêm vào giỏ */}
                      <button
                        type="button"
                        onClick={() => handleAddToCart(false)}
                        disabled={isAdding || isOutOfStock || exceedsSelectedInventory || (activeVariants.length > 1 && !selectedVariant)}
                        className={`flex h-9 w-full items-center justify-center gap-1 rounded-[2px] text-xs font-bold shadow-xs transition cursor-pointer sm:h-11 sm:gap-2 sm:text-sm ${
                          added
                            ? "bg-emerald-600 border border-emerald-600 text-white"
                            : "border-2 border-vnx-primary bg-white text-vnx-primary hover:bg-[#edf7dc]"
                        }`}
                      >
                        {isAdding ? (
                          <>
                            <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-vnx-primary border-t-transparent" />
                            <span>Đang xử lý...</span>
                          </>
                        ) : added ? (
                          <>
                            <Check className="h-4 w-4 stroke-[2.5]" />
                            <span>Đã thêm vào giỏ!</span>
                          </>
                        ) : (
                          <>
                            <ShoppingCart className="h-4 w-4" />
                            <span>Thêm vào giỏ</span>
                          </>
                        )}
                      </button>

                      {/* Nút Mua ngay - Đồng bộ màu xanh thương hiệu vnx-primary */}
                      <button
                        type="button"
                        onClick={() => handleAddToCart(true)}
                        disabled={isAdding || isOutOfStock || exceedsSelectedInventory || (activeVariants.length > 1 && !selectedVariant)}
                        className="flex h-9 w-full items-center justify-center gap-1 rounded-[2px] bg-vnx-primary text-xs font-bold text-white shadow-xs transition hover:bg-vnx-primary-hover cursor-pointer sm:h-11 sm:gap-2 sm:text-sm"
                      >
                        Mua ngay
                      </button>
                    </div>

                    {errorMessage && (
                      <p className="text-xs font-semibold text-red-600 animate-in fade-in">
                        {errorMessage}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3">
                    <Link href={`/${product.slug}/`} onClick={onClose} className="flex h-10 w-full items-center justify-center gap-2 rounded-[2px] bg-vnx-primary text-sm font-bold text-white shadow-xs transition hover:bg-vnx-primary-hover sm:h-12">
                      <ExternalLink className="h-4 w-4" />
                      <span>Xem thông tin sản phẩm</span>
                    </Link>
                  </div>
                )}

                <div className={`mt-3 grid gap-2 sm:block ${onCompare ? "grid-cols-2" : "grid-cols-1"}`}>
                {onCompare && (
                  <button
                    type="button"
                    aria-pressed={isCompared}
                    disabled={(compareDisabled && !isCompared) || (activeVariants.length > 1 && !selectedVariant)}
                    onClick={() => onCompare(comparisonProduct)}
                    className={`flex h-9 w-full items-center justify-center gap-2 rounded-[2px] border text-xs font-semibold transition sm:mt-0 sm:h-10 sm:text-sm ${
                      isCompared
                        ? "border-vnx-primary bg-blue-50 text-vnx-primary"
                        : compareDisabled || (activeVariants.length > 1 && !selectedVariant)
                          ? "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400"
                          : "cursor-pointer border-blue-200 bg-white text-vnx-primary hover:bg-[#edf7dc]"
                    }`}
                    title={compareDisabled ? "Chỉ so sánh tối đa 3 sản phẩm cùng loại" : undefined}
                  >
                    {isCompared ? <Check className="h-4 w-4" /> : <ArrowLeftRight className="h-4 w-4" />}
                    {isCompared ? "Đã chọn so sánh" : activeVariants.length > 1 && !selectedVariant ? "Chọn phiên bản trước" : "Thêm vào so sánh"}
                  </button>
                )}

                <WishlistButton
                  productId={String(product.id)}
                  productName={product.name}
                  variantId={selectedVariant?.id ?? (activeVariants.length === 1 ? activeVariants[0].id : undefined)}
                  onBeforeLogin={onClose}
                  showLabel
                  className="mt-0 flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-[2px] border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 disabled:cursor-wait disabled:opacity-60 sm:mt-2 sm:h-10 sm:text-sm"
                />
                </div>

                {/* View Details Link */}
                <div className="mt-2 pt-1 text-center sm:mt-4 sm:pt-3 sm:text-left">
                  <Link
                    href={`/${product.slug}/`}
                    onClick={onClose}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-vnx-primary hover:text-vnx-primary hover:underline"
                  >
                    <span>Xem trang chi tiết sản phẩm</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
        {canScrollDown && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex h-10 items-end justify-center gap-1 bg-gradient-to-t from-white via-white/90 to-transparent pb-1 text-xs font-semibold text-vnx-primary sm:hidden">
            Cuộn xuống để xem đầy đủ <ChevronDown className="h-3.5 w-3.5" />
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
