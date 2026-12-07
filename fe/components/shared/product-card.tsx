"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { useCartStore } from "@/store/use-cart-store";
import Link from "next/link";
import { ShoppingCart, Eye, ExternalLink, ImageIcon, Plus, Check, Star, ArrowLeftRight, Cpu, HardDrive, Headphones, Keyboard, Laptop, MemoryStick, Monitor, Printer, Router } from "lucide-react";
import { formatPrice, type CatalogCardProduct } from "@/lib/catalog-card-product";
import { PromotionCountdown } from "@/components/shared/promotion-countdown";
import { WishlistButton } from "@/components/shared/wishlist-button";

export function ProductCard({ 
  product, 
  variant = "default",
  onQuickView,
  onCompare,
  isCompared = false,
  compareDisabled = false,
}: { 
  product: CatalogCardProduct;
  variant?: "default" | "elevated";
  onQuickView?: (product: CatalogCardProduct, buyNowOnSelect?: boolean) => void;
  onCompare?: () => void;
  isCompared?: boolean;
  compareDisabled?: boolean;
}) {
  const router = useRouter();
  const addItem = useCartStore((state) => state.addItem);
  const prepareBuyNow = useCartStore((state) => state.prepareBuyNow);
  const [isAdding, setIsAdding] = useState(false);
  const [isAdded, setIsAdded] = useState(false);
  const [expiredPromotionKey, setExpiredPromotionKey] = useState<string | null>(null);
  const promotionKey = `${product.slug}:${product.promotionEndsAt ?? ""}`;
  const promotionExpired = expiredPromotionKey === promotionKey;
  const activeVariants = product.variants?.filter((item) => item.status === "ACTIVE") ?? [];
  const hasMultipleVariants = activeVariants.length > 1;
  const hasFixedVariant = activeVariants.some((item) => item.pricingMode === "FIXED" && Number(item.price) > 0);
  const salePrice = product.price || Math.min(...activeVariants.filter((item) => item.pricingMode === "FIXED" && Number(item.price) > 0).map((item) => Number(item.price)));
  const displayPrice = promotionExpired && product.comparePrice ? product.comparePrice : salePrice;

  const handleAddToCart = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (isAdding) return;
    if (hasMultipleVariants) {
      onQuickView?.(product);
      return;
    }

    setIsAdding(true);
    const variantId = product.variantId || String(product.id);
    const res = await addItem({
      id: String(product.id),
      variantId,
      name: product.name,
      slug: product.slug,
      imageUrl: product.images?.[0],
      price: displayPrice,
    });
    setIsAdding(false);

    if (res.success) {
      setIsAdded(true);
      setTimeout(() => setIsAdded(false), 1800);
    } else if (res.code === "ORDER_PRICE_CHANGED") {
      setExpiredPromotionKey(promotionKey);
      router.refresh();
    }
  };

  const handleBuyNow = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (hasMultipleVariants) {
      onQuickView?.(product, true);
      return;
    }
    if (isAdding || isContact) return;

    setIsAdding(true);
    const variantId = product.variantId || String(product.id);
    const res = await prepareBuyNow({
      id: String(product.id),
      variantId,
      name: product.name,
      slug: product.slug,
      imageUrl: product.images?.[0],
      price: displayPrice,
    });
    setIsAdding(false);

    if (!res.success) {
      if (res.code === "ORDER_PRICE_CHANGED") {
        setExpiredPromotionKey(promotionKey);
        router.refresh();
      }
      return;
    }

    router.push("/gio-hang/");
  };
  const isContact = hasFixedVariant
    ? false
    : product.pricingMode === "CONTACT" || !(product.price && Number(product.price) > 0);
  const isDiscounted =
    !promotionExpired && !isContact && product.comparePrice && product.comparePrice > salePrice;
  const discountPercent = isDiscounted 
    ? Math.round(((product.comparePrice! - product.price) / product.comparePrice!) * 100) 
    : 0;

  const displayImage = product.images?.[0];
  const typeName = `${product.productTypeName ?? ""} ${product.category ?? ""}`.toLowerCase();
  const PlaceholderIcon = typeName.includes("laptop") ? Laptop
    : typeName.includes("màn hình") || typeName.includes("monitor") ? Monitor
      : typeName.includes("cpu") || typeName.includes("vi xử lý") ? Cpu
        : typeName.includes("ram") || typeName.includes("bộ nhớ") ? MemoryStick
          : typeName.includes("ssd") || typeName.includes("lưu trữ") ? HardDrive
            : typeName.includes("router") || typeName.includes("mạng") ? Router
              : typeName.includes("máy in") || typeName.includes("printer") ? Printer
                : typeName.includes("tai nghe") || typeName.includes("audio") ? Headphones
                  : typeName.includes("keyboard") || typeName.includes("bàn phím") ? Keyboard
                    : ImageIcon;
  return (
    <article className={`group relative flex h-full min-w-0 cursor-pointer flex-col overflow-hidden rounded-[4px] border transition-all duration-300 hover:border-[#a8e63b] text-slate-900 ${
      variant === "elevated" 
        ? "bg-slate-50 border-[#e2e8df] shadow-[0_8px_30px_rgba(0,0,0,0.04)] hover:shadow-[0_12px_32px_rgba(83,120,34,0.12)]"
        : "bg-white border-[#e2e8df] hover:shadow-[0_12px_32px_rgba(83,120,34,0.1)]"
    }`}>
      
      {/* Khung Hình ảnh + Hiệu ứng Hover */}
      <div className={`relative aspect-[4/3] w-full overflow-hidden p-2 sm:aspect-square sm:p-3 ${variant === "elevated" ? "bg-slate-100" : "bg-white"}`}>
        {/* Thẻ bọc ngoài chứa kích thước chuẩn cho Image */}
        <div className="relative h-full w-full">
          {displayImage ? (
            <Image
              alt={product.name}
              className="object-contain transition-transform duration-700 group-hover:scale-110"
              fill
              sizes="(max-width: 639px) 50vw, (max-width: 1200px) 33vw, 25vw"
              src={displayImage}
            />
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center overflow-hidden rounded-[4px] bg-[radial-gradient(ellipse_at_70%_25%,#f5fbe9_0%,#edf5df_48%,#e5edda_100%)] text-[#4e6d2a] transition-transform duration-700 group-hover:scale-105">
              <div className="grid h-20 w-20 place-items-center rounded-[4px] border border-[#d2e7ac] bg-white/70 shadow-[0_8px_24px_rgba(57,84,25,.08)] sm:h-24 sm:w-24">
                <PlaceholderIcon className="h-10 w-10 stroke-[1.35] text-[#668c2a] sm:h-12 sm:w-12" aria-hidden="true" />
              </div>
              <span className="mt-3 text-[9px] font-extrabold uppercase tracking-[.13em] text-[#78866a]">Ảnh minh họa</span>
            </div>
          )}
        </div>
        
        {isDiscounted && (
          <span className="absolute bottom-2 left-2 z-10 flex items-center justify-center gap-1 rounded-full bg-red-500 px-2.5 py-0.5 text-xs font-bold tracking-wide text-white shadow-sm transition-all">
            -{discountPercent}%
          </span>
        )}
        {product.promotionEndsAt && (
          <div className="absolute right-2 top-2 z-10">
            <PromotionCountdown endsAt={product.promotionEndsAt} compact onExpire={() => { setExpiredPromotionKey(promotionKey); router.refresh(); }} />
          </div>
        )}
        <div className="absolute left-2 top-2 z-30">
          <WishlistButton productId={String(product.id)} productName={product.name} variantId={product.variantId} className="grid h-8 w-8 cursor-pointer place-items-center rounded-[2px] border border-slate-200 bg-white/95 text-slate-500 shadow-sm hover:border-rose-300 hover:text-rose-600 disabled:cursor-wait disabled:opacity-60" />
        </div>
        {product.slug.startsWith("pntech-demo-") && (
          <span className="absolute right-2 top-2 z-10 rounded-[4px] bg-[#edf7dc] px-2 py-1 text-[8px] font-extrabold tracking-[.08em] text-[#466b20]">MẪU LOCAL</span>
        )}
        {/* Lớp phủ Hover (Overlay) chứa các nút Hành động */}
        <div
          className="absolute inset-0 z-20 hidden cursor-pointer flex-col items-center justify-center gap-2.5 bg-black/5 opacity-0 backdrop-blur-[1px] transition-all duration-300 group-hover:opacity-100 sm:flex"
          onClick={() => router.push(`/${product.slug}/`)}
        >
          
          {/* Nút Mua ngay hoặc Liên hệ */}
          <button 
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (isContact) {
                router.push(`/${product.slug}/`);
              } else {
                void handleBuyNow(e);
              }
            }}
            className="relative flex w-[85%] h-[38px] -translate-y-2 items-center justify-center overflow-hidden rounded-[4px] bg-vnx-primary text-sm font-bold text-white shadow-[0_4px_15px_rgba(47,73,28,0.22)] transition-all duration-300 hover:bg-[#a8e63b] hover:text-[#1b2618] group-hover:translate-y-0 cursor-pointer"
          >
            {/* Trạng thái mặc định */}
            <div className="flex items-center gap-2 transition-all duration-300 group-hover:translate-y-6 group-hover:opacity-0">
              {isContact ? <ExternalLink className="h-4 w-4" /> : <ShoppingCart className="h-4 w-4" />}
              {isContact ? "Xem chi tiết" : isAdding ? "Đang xử lý..." : "Mua ngay"}
            </div>
            
            {/* Hiệu ứng Hover */}
            <div className="absolute inset-0 flex items-center justify-center gap-2">
              {isContact ? (
                <ExternalLink className="h-4 w-4 -translate-x-24 opacity-0 transition-all duration-500 ease-out group-hover:translate-x-0 group-hover:opacity-100" />
              ) : (
                <ShoppingCart className="h-4 w-4 -translate-x-24 opacity-0 transition-all duration-500 ease-out group-hover:translate-x-0 group-hover:opacity-100" />
              )}
              <span className="translate-y-4 opacity-0 transition-all duration-300 delay-200 group-hover:translate-y-0 group-hover:opacity-100">
                {isContact ? "Xem chi tiết" : isAdding ? "Đang xử lý..." : "Mua ngay"}
              </span>
            </div>
          </button>

          {/* Hàng chứa Xem nhanh */}
          <div className="flex w-[85%] gap-2 translate-y-2 transition-all duration-300 group-hover:translate-y-0">
            {/* Nút Xem nhanh */}
            <button 
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (onQuickView) {
                  onQuickView(product);
                } else {
                  console.log("Quick view", product.slug);
                }
              }}
              className="flex flex-1 h-[36px] items-center justify-center gap-1.5 rounded-[2px] bg-white text-xs font-bold text-slate-800 shadow-[0_4px_15px_rgba(0,0,0,0.08)] transition-all hover:bg-slate-50 hover:text-vnx-primary cursor-pointer"
              title="Xem nhanh"
            >
              <Eye className="h-3.5 w-3.5" /> 
              Xem nhanh
            </button>
          </div>
        </div>
      </div>

      {/* Thông tin sản phẩm */}
      <div className="flex min-w-0 flex-1 flex-col p-2.5 sm:p-4">
        {/* Brand & Category */}
        <div className="flex items-center justify-between">
          <p className="max-w-full truncate text-xs font-black uppercase tracking-wider text-vnx-primary">
            {product.brand}
          </p>
          <p className="hidden text-xs font-medium text-slate-400 sm:block">
            {product.category}
          </p>
        </div>

        {/* Tên sản phẩm */}
        <h3 className="mt-1.5 line-clamp-2 min-h-9 text-xs font-bold leading-[18px] transition-colors group-hover:text-vnx-primary sm:mt-2 sm:min-h-10 sm:text-sm sm:leading-5">
          <Link href={`/${product.slug}/`} className="before:absolute before:inset-0 before:z-10">{product.name}</Link>
        </h3>
        {product.variantLabel && <p className="mt-1 truncate text-xs font-medium text-violet-700">Phiên bản: {product.variantLabel}</p>}
        {product.matchingVariantCount != null && product.matchingVariantCount > 1 && <p className="mt-1 text-xs font-medium text-slate-500">{product.matchingVariantCount} phiên bản phù hợp</p>}

        <div role="group" className="mt-1 flex min-h-4 items-center gap-1 text-xs leading-4" aria-label={[
          product.reviewSummary?.total
            ? `${product.reviewSummary.averageRating.toFixed(1)} trên 5 sao, ${product.reviewSummary.total} đánh giá`
            : "Chưa có đánh giá",
          product.soldQuantity != null ? `Đã bán ${product.soldQuantity.toLocaleString("vi-VN")}` : null,
        ].filter(Boolean).join(", ")}>
          {product.reviewSummary?.total ? <>
            <Star className="h-3 w-3 fill-amber-400 text-amber-400" aria-hidden="true" />
            <span className="font-semibold text-slate-700">{product.reviewSummary.averageRating.toFixed(1)}</span>
            <span className="text-slate-400">({product.reviewSummary.total})</span>
          </> : <span className="text-slate-400">Chưa có đánh giá</span>}
          {product.soldQuantity != null && (
            <span className="ml-auto hidden whitespace-nowrap text-slate-500 sm:inline">Đã bán {product.soldQuantity.toLocaleString("vi-VN")}</span>
          )}
        </div>
        
        {/* Giá và nút Thêm giỏ hàng */}
        <div className="relative z-20 mt-auto flex flex-col justify-end pt-2 sm:pt-4">
          <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <div className="flex min-w-0 flex-1 flex-col items-start">
              {isContact ? (
                <strong className="block text-sm font-black text-vnx-primary leading-tight sm:text-base">
                  Liên hệ
                </strong>
              ) : (
                <>
                  {product.matchingVariantCount != null && product.matchingVariantCount > 1 && <span className="text-xs font-semibold text-slate-500">Từ</span>}
                  <div className="flex w-full items-baseline justify-between gap-1 sm:contents">
                    <strong className="block whitespace-nowrap text-[13px] font-black leading-tight text-red-600 sm:text-lg">
                      {formatPrice(displayPrice)}
                    </strong>
                    {product.availabilityLabel && <span className={`whitespace-nowrap text-[10px] font-semibold sm:mt-0.5 sm:block sm:text-xs ${product.availabilityLabel === "Còn hàng" ? "text-emerald-700" : product.availabilityLabel === "Đặt hàng" ? "text-amber-700" : "text-slate-500"}`}>{product.availabilityLabel}</span>}
                  </div>
                  {isDiscounted && product.comparePrice && (
                    <del className="text-xs font-medium text-slate-400">
                      {formatPrice(product.comparePrice)}
                    </del>
                  )}
                </>
              )}
            </div>
            
            {/* Nút Thêm vào giỏ hàng có dấu cộng (+), bo góc 2px */}
            <div className="grid w-full grid-cols-[2rem_2rem_minmax(0,1fr)] gap-1 sm:flex sm:w-auto sm:shrink-0 sm:items-center sm:justify-end sm:gap-2">
            {onQuickView && (
              <button
                type="button"
                aria-label={`Xem nhanh ${product.name}`}
                title="Xem nhanh"
                onClick={(event) => { event.preventDefault(); event.stopPropagation(); onQuickView(product); }}
                className="z-20 flex h-8 w-8 cursor-pointer items-center justify-center rounded-[3px] bg-white text-vnx-primary ring-1 ring-inset ring-[#dce8ce] hover:bg-[#edf7dc] sm:hidden"
              >
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
            {onCompare && (
              <button
                type="button"
                aria-pressed={isCompared}
                aria-label={isCompared ? `Bỏ ${product.name} khỏi so sánh` : `So sánh ${product.name}`}
                title={compareDisabled ? "Chỉ so sánh sản phẩm cùng loại" : isCompared ? "Bỏ khỏi so sánh" : hasMultipleVariants ? "Chọn phiên bản để so sánh" : "Thêm vào so sánh"}
                disabled={compareDisabled && !isCompared}
                onClick={(event) => { event.preventDefault(); event.stopPropagation(); if (!isCompared && hasMultipleVariants && onQuickView) onQuickView(product); else onCompare?.(); }}
                className={`flex h-8 w-8 items-center justify-center rounded-[3px] ring-1 ring-inset transition sm:h-10 sm:w-10 ${
                  isCompared
                    ? "cursor-pointer bg-vnx-primary text-white ring-vnx-primary"
                    : compareDisabled
                      ? "cursor-not-allowed bg-slate-100 text-slate-400 ring-slate-200"
                      : "cursor-pointer bg-white text-vnx-primary ring-[#dce8ce] hover:bg-[#edf7dc]"
                }`}
              >
                {isCompared ? <Check className="h-3.5 w-3.5 shrink-0" /> : <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" />}
              </button>
            )}
            {isContact ? (
              <button
                type="button"
                onClick={() => router.push(`/${product.slug}/`)}
                aria-label={`Xem chi tiết ${product.name}`}
                className="relative z-20 flex h-8 min-w-0 w-full cursor-pointer items-center justify-center gap-1 rounded-[3px] bg-vnx-primary px-1 text-[10px] font-semibold text-white transition-all hover:-translate-y-0.5 hover:bg-[#a8e63b] hover:text-[#1b2618] hover:shadow-sm sm:h-10 sm:w-10 sm:px-0"
              >
                <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate sm:hidden">Xem chi tiết</span>
              </button>
            ) : (
              <button 
                type="button"
                onClick={handleAddToCart}
                disabled={isAdding}
                className={`relative z-20 flex h-8 min-w-0 w-full shrink-0 items-center justify-center gap-1 rounded-[3px] px-1 text-[10px] font-semibold transition-all duration-200 active:scale-95 cursor-pointer sm:h-10 sm:w-10 sm:gap-0 sm:px-0 ${
                  isAdded
                    ? "bg-emerald-600 text-white shadow-md shadow-emerald-600/30 ring-2 ring-emerald-500/20"
                    : "bg-[#f2f8e9] text-vnx-primary shadow-sm ring-1 ring-inset ring-[#dce8ce] hover:bg-[#e4f2cd] hover:ring-[#a8cc71]"
                }`}
                title={isAdded ? "Đã thêm vào giỏ hàng" : hasMultipleVariants ? "Chọn phiên bản để thêm vào giỏ" : "Thêm vào giỏ hàng"}
                aria-label={isAdded ? "Đã thêm vào giỏ hàng" : hasMultipleVariants ? "Chọn phiên bản để thêm vào giỏ" : "Thêm vào giỏ hàng"}
              >
                {isAdding ? (
                  <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                ) : isAdded ? (
                  <Check className="h-4 w-4 stroke-[2.5]" />
                ) : (
                  <>
                    <ShoppingCart className="h-4 w-4" />
                    <span className="absolute -right-1 -top-1 hidden h-4 w-4 place-items-center rounded-full bg-white text-vnx-primary shadow-sm ring-1 ring-blue-100 sm:grid">
                      <Plus className="h-3 w-3 stroke-[3]" />
                    </span>
                  </>
                )}
                <span className="truncate sm:hidden">{isAdding ? "Đang thêm" : isAdded ? "Đã thêm" : "Thêm giỏ"}</span>
              </button>
            )}
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
