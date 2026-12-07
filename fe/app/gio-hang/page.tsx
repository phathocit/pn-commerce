"use client";

import { Fragment, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { getImageSrc } from "@/lib/image-url";
import { Breadcrumb } from "@/components/shared/breadcrumb";
import {
  ShoppingCart,
  Trash2,
  Minus,
  Plus,
  ArrowLeft,
  ArrowRight,
  AlertTriangle,
  RefreshCw,
  CheckCircle2,
  ShieldCheck,
  Package,
  ChevronDown,
  X,
} from "lucide-react";
import { useCartStore } from "@/store/use-cart-store";
import { CartPageSkeleton } from "@/components/shared/route-skeletons";

function formatVND(amount: number) {
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
  }).format(amount);
}

export default function CartPage() {
  const router = useRouter();
  const {
    items,
    hydrated,
    verifiedItems,
    isVerifying,
    verificationError,
    syncStatus,
    syncError,
    updateQuantity,
    removeItem,
    removeSelectedItems,
    refreshCart,
    toggleSelectItem,
    toggleSelectAll,
  } = useCartStore();

  const [rowError, setRowError] = useState<Record<string, string>>({});
  const [updatingRow, setUpdatingRow] = useState<Record<string, boolean>>({});
  const [showCartReview, setShowCartReview] = useState(false);
  const cartItemsRef = useRef<HTMLUListElement>(null);
  const [hasMoreItemsBelow, setHasMoreItemsBelow] = useState(false);
  const [collapsedBuilds, setCollapsedBuilds] = useState<Record<string, boolean>>({});
  const [, startTransition] = useTransition();

  useEffect(() => {
    if (hydrated) {
      refreshCart().catch(() => {});
    }
  }, [hydrated, refreshCart]);

  useEffect(() => {
    const list = cartItemsRef.current;
    if (!list) return;

    const updateScrollHint = () => {
      setHasMoreItemsBelow(
        list.scrollHeight > list.clientHeight &&
          list.scrollTop + list.clientHeight < list.scrollHeight - 2,
      );
    };

    updateScrollHint();
    list.addEventListener("scroll", updateScrollHint, { passive: true });
    const observer = typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(updateScrollHint)
      : null;
    observer?.observe(list);
    Array.from(list.children).forEach((item) => observer?.observe(item));

    return () => {
      list.removeEventListener("scroll", updateScrollHint);
      observer?.disconnect();
    };
  }, [items.length, verifiedItems]);

  if (!hydrated) {
    return <CartPageSkeleton />;
  }

  const checkoutItems = items.filter((item) => {
    const verified = verifiedItems[item.product.variantId];
    return item.selected !== false && verified?.purchasable && verified.price !== null && verified.price > 0;
  });
  const validPurchasableCount = checkoutItems.length;
  const selectedQuantity = checkoutItems.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = checkoutItems.reduce((sum, item) => sum + (verifiedItems[item.product.variantId].price ?? 0) * item.quantity, 0);
  const vatTotal = checkoutItems.reduce((sum, item) => {
    const verified = verifiedItems[item.product.variantId];
    return sum + Math.round((verified.price ?? 0) * item.quantity * verified.vatRate / 100);
  }, 0);
  const totalAmount = subtotal + vatTotal;
  const displayItems = [...items].sort((a, b) => (a.pcBuild?.id ?? `~${a.lineId ?? a.product.variantId}`).localeCompare(b.pcBuild?.id ?? `~${b.lineId ?? b.product.variantId}`));

  if (items.length === 0) {
    return (
      <main className="min-h-[70vh] bg-[#f8fafc] py-16">
        <div className="mx-auto mb-6 max-w-[1440px] px-4 sm:px-6 lg:px-8">
          <Breadcrumb items={[{ label: "Trang chủ", href: "/" }, { label: "Giỏ hàng" }]} />
        </div>
        <div className="mx-auto max-w-2xl px-4 text-center">
          <div className="mx-auto mb-6 flex h-24 w-24 items-center justify-center rounded-full bg-blue-50 text-vnx-primary shadow-sm">
            <ShoppingCart className="h-12 w-12" />
          </div>
          <h1 className="text-2xl font-black text-slate-900 sm:text-3xl">
            Giỏ hàng của bạn đang trống
          </h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            Chưa có sản phẩm nào được chọn trong giỏ hàng. Hãy khám phá các giải pháp công nghệ, linh kiện và thiết bị chính hãng tại PNTECH.
          </p>
          <div className="mt-8">
            <Link
              href="/san-pham/"
              className="inline-flex items-center gap-2 rounded bg-vnx-primary px-8 py-3.5 text-sm font-bold text-white shadow-md shadow-blue-500/20 transition hover:bg-vnx-primary-hover"
            >
              <ArrowLeft className="h-4 w-4" /> Tiếp tục khám phá sản phẩm
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const allSelected = items.every((i) => i.selected !== false);

  async function handleQtyChange(lineId: string, newQty: number) {
    if (newQty <= 0) {
      removeItem(lineId);
      return;
    }
    setUpdatingRow((prev) => ({ ...prev, [lineId]: true }));
    setRowError((prev) => ({ ...prev, [lineId]: "" }));

    const res = await updateQuantity(lineId, newQty);
    setUpdatingRow((prev) => ({ ...prev, [lineId]: false }));

    if (!res.success) {
      setRowError((prev) => ({
        ...prev,
        [lineId]: res.message || "Không thể cập nhật số lượng",
      }));
      setTimeout(() => {
        setRowError((prev) => ({ ...prev, [lineId]: "" }));
      }, 5000);
    }
  }

  return (
    <main className="min-h-[80vh] bg-[#f8fafc] py-8 sm:py-12">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8">
        <div className="mb-4">
          <Breadcrumb items={[{ label: "Trang chủ", href: "/" }, { label: "Giỏ hàng" }]} />
        </div>
        {/* Header / Title */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h1 className="text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">
              Giỏ hàng của bạn
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              Kiểm tra số lượng, thông số và trạng thái khả dụng từ máy chủ trước khi đặt hàng.
            </p>
            {syncStatus === "syncing" ? (
              <p className="mt-1 text-xs font-medium text-blue-700">Đang đồng bộ giỏ hàng trên các thiết bị…</p>
            ) : null}
          </div>
        </div>

        {/* Verification Network Error Banner */}
        {(syncError || verificationError) && (
          <div className="mb-6 flex items-center justify-between rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 shadow-sm">
            <div className="flex items-center gap-3">
              <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600" />
              <span>
                <strong>Chưa đồng bộ được giỏ hàng:</strong> {syncError || verificationError}. Bản tạm trên thiết bị vẫn được giữ; giá và tồn kho cần được xác thực lại.
              </span>
            </div>
            <button
              onClick={() => refreshCart()}
              className="shrink-0 rounded bg-amber-600 px-3 py-1 text-xs font-bold text-white hover:bg-amber-700 cursor-pointer"
            >
              Thử lại
            </button>
          </div>
        )}

        <div className="grid gap-8 lg:grid-cols-12">
          {/* Items List */}
          <div className="lg:col-span-8">
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              {/* Table header control */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/80 px-4 py-3 sm:px-6">
                <label className="flex items-center gap-3 cursor-pointer text-xs font-black uppercase tracking-wider text-slate-600">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={(e) => toggleSelectAll(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-vnx-primary focus:ring-vnx-primary"
                  />
                  Chọn tất cả ({items.length} mặt hàng)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => {
                      startTransition(() => {
                        refreshCart().catch(() => {});
                      });
                    }}
                    disabled={isVerifying}
                    aria-label="Cập nhật giá và tồn kho"
                    className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 shadow-sm transition hover:border-vnx-primary/40 hover:bg-[#edf7dc] hover:text-vnx-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vnx-primary/30 disabled:cursor-not-allowed disabled:opacity-60"
                    title="Cập nhật giá và tồn kho mới nhất"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${isVerifying ? "animate-spin text-vnx-primary" : ""}`}
                    />
                  </button>
                  <button
                    onClick={() => {
                      const selectedCount = items.filter((item) => item.selected !== false).length;
                      if (selectedCount > 0 && window.confirm(`Xóa ${selectedCount} mặt hàng đang chọn khỏi giỏ hàng?`)) {
                        removeSelectedItems();
                      }
                    }}
                    disabled={!items.some((item) => item.selected !== false)}
                    aria-label="Xóa các mặt hàng đã chọn"
                    title="Xóa các mặt hàng đã chọn"
                    className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-md border border-red-200 bg-white text-red-600 shadow-sm transition hover:border-red-300 hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Items */}
              <div className="relative">
              <ul
                ref={cartItemsRef}
                className="h-[500px] max-h-[70vh] divide-y divide-slate-100 overflow-y-scroll overscroll-contain"
              >
                {displayItems.map((item, index) => {
                  const firstInBuild = Boolean(item.pcBuild) && displayItems[index - 1]?.pcBuild?.id !== item.pcBuild?.id;
                  const buildCount = item.pcBuild ? displayItems.filter((candidate) => candidate.pcBuild?.id === item.pcBuild?.id).length : 0;
                  const isBuildCollapsed = item.pcBuild ? collapsedBuilds[item.pcBuild.id] : false;
                  const lineId = item.lineId ?? item.product.variantId;
                  const verified = verifiedItems[item.product.variantId];
                  const isPurchasable = verified?.purchasable ?? true;
                  const currentPrice =
                    verified?.price !== undefined && verified.price !== null
                      ? verified.price
                      : item.product.price;

                  const isUpdating = updatingRow[lineId];
                  const errMsg = rowError[lineId];

                  return (
                    <Fragment key={lineId}>
                    {firstInBuild && item.pcBuild && <li className="sticky top-0 z-10 border-y border-blue-100 bg-blue-50/95 px-4 py-2 sm:px-6"><button type="button" aria-expanded={!isBuildCollapsed} onClick={() => setCollapsedBuilds((current) => ({ ...current, [item.pcBuild!.id]: !current[item.pcBuild!.id] }))} className="flex w-full cursor-pointer items-center justify-between text-left text-sm font-bold text-vnx-primary"><span>{item.pcBuild.name} <span className="font-medium text-slate-500">· {buildCount} linh kiện</span></span><ChevronDown className={`h-4 w-4 transition-transform ${isBuildCollapsed ? '-rotate-90' : ''}`} /></button></li>}
                    {(!item.pcBuild || !isBuildCollapsed) && <li
                      key={lineId}
                      className={`p-4 transition sm:p-6 ${
                        !isPurchasable ? "bg-red-50/30" : "hover:bg-slate-50/50"
                      }`}
                    >
                      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                        <div className="flex items-center gap-3">
                          <input
                            type="checkbox"
                            checked={item.selected !== false}
                            onChange={(e) =>
                              toggleSelectItem(
                                lineId,
                                e.target.checked,
                              )
                            }
                            className="h-4 w-4 rounded border-slate-300 text-vnx-primary focus:ring-vnx-primary cursor-pointer"
                          />

                          {/* Image */}
                          <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                            {item.product.imageUrl ? (
                              <Image
                                src={getImageSrc(item.product.imageUrl)}
                                alt={item.product.name}
                                fill
                                className="object-contain p-1"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-slate-300">
                                <Package className="h-8 w-8" />
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Title, details & status */}
                        <div className="min-w-0 flex-1">
                          <h2 className="line-clamp-2 text-sm font-bold text-slate-900 hover:text-vnx-primary">
                            <Link
                              href={
                                item.product.slug
                                  ? `/${item.product.slug}/`
                                  : "/san-pham/"
                              }
                            >
                              {item.product.name}
                            </Link>
                          </h2>

                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                            {item.product.variantName && (
                              <span className="font-semibold text-slate-700">
                                Phiên bản: {item.product.variantName}
                              </span>
                            )}
                            {item.product.sku && (
                              <span>SKU: {item.product.sku}</span>
                            )}
                          </div>

                          {/* Availability status badges */}
                          <div className="mt-2">
                            {!isPurchasable ? (
                              <div className="inline-flex items-center gap-1.5 rounded-md bg-red-100 px-2.5 py-1 text-xs font-bold text-red-700">
                                <AlertTriangle className="h-3.5 w-3.5" />
                                {verified?.message || "Không thể đặt hàng phiên bản này"}
                              </div>
                            ) : verified?.inventoryMode === "ORDER_ON_REQUEST" ? (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700">
                                <CheckCircle2 className="h-3.5 w-3.5" /> Đặt hàng theo yêu cầu (Order)
                              </span>
                            ) : verified?.availableQuantity !== null &&
                              verified?.availableQuantity !== undefined ? (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                                <CheckCircle2 className="h-3.5 w-3.5" /> Tồn kho khả dụng: {verified.availableQuantity}
                              </span>
                            ) : null}
                          </div>

                          {errMsg && (
                            <p className="mt-1.5 text-xs font-bold text-red-600">
                              {errMsg}
                            </p>
                          )}
                        </div>

                        {/* Price, Quantity, Row Total & Actions */}
                        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-3 sm:border-0 sm:pt-0">
                          {/* Unit price */}
                          <div className="text-right sm:min-w-[100px]">
                            {currentPrice !== null && currentPrice > 0 ? (
                              <>
                                <p className="text-sm font-black text-slate-900">
                                  {formatVND(currentPrice)}
                                </p>
                                {verified?.comparePrice != null && verified.comparePrice > currentPrice && <del className="block text-xs text-slate-400">{formatVND(verified.comparePrice)}</del>}
                                <span className="text-xs text-slate-400">Đơn giá</span>
                              </>
                            ) : (
                              <span className="inline-block rounded bg-blue-50 px-2 py-0.5 text-xs font-bold text-vnx-primary">
                                Liên hệ
                              </span>
                            )}
                          </div>

                          {/* Quantity control */}
                          <div className="flex items-center rounded border border-slate-300 bg-white">
                            <button
                              type="button"
                              disabled={isUpdating || item.quantity <= 1}
                              onClick={() =>
                                handleQtyChange(
                                  lineId,
                                  item.quantity - 1,
                                )
                              }
                              className="flex h-8 w-8 items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="w-10 text-center text-xs font-black text-slate-800">
                              {isUpdating ? "..." : item.quantity}
                            </span>
                            <button
                              type="button"
                              disabled={isUpdating}
                              onClick={() =>
                                handleQtyChange(
                                  lineId,
                                  item.quantity + 1,
                                )
                              }
                              className="flex h-8 w-8 items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>

                          {/* Row Total */}
                          <div className="text-right sm:min-w-[120px]">
                            {isPurchasable && currentPrice !== null && currentPrice > 0 ? (
                              <p className="text-sm font-black text-red-600">
                                {formatVND(currentPrice * item.quantity)}
                              </p>
                            ) : (
                              <span className="text-xs text-slate-400">Không tính tổng</span>
                            )}
                          </div>

                          {/* Delete button */}
                          <button
                            type="button"
                            onClick={() => removeItem(lineId)}
                            className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-500 cursor-pointer"
                            title="Xóa mặt hàng khỏi giỏ"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    </li>}
                    </Fragment>
                  );
                })}
              </ul>
              {hasMoreItemsBelow && (
                <div className="pointer-events-none absolute inset-x-0 bottom-0 flex h-16 items-end justify-center bg-gradient-to-t from-white via-white/90 to-transparent pb-2">
                  <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white/95 px-3 py-1 text-xs font-semibold text-slate-500 shadow-sm">
                    Cuộn để xem thêm
                    <ChevronDown className="h-3.5 w-3.5" />
                  </span>
                </div>
              )}
              </div>
            </div>
          </div>

          {/* Summary Sidebar */}
          <div className="lg:col-span-4">
            <div className="sticky top-24 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-lg font-black uppercase text-slate-900 border-b border-slate-100 pb-3">
                Tóm tắt đơn hàng
              </h2>

              <div className="mt-4 space-y-3 text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>Số sản phẩm</span>
                  <span className="font-bold text-slate-900">
                    {selectedQuantity}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Tiền hàng (chưa VAT)</span>
                  <span className="font-medium text-slate-900">{formatVND(subtotal)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>VAT sản phẩm</span>
                  <span className="font-medium text-slate-900">{formatVND(vatTotal)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Phí vận chuyển</span>
                  <span className="text-xs text-slate-500">Tính ở bước thanh toán theo tỉnh/thành</span>
                </div>

                <div className="border-t border-slate-200 pt-3">
                  <div className="flex items-baseline justify-between">
                    <span className="text-base font-bold text-slate-900">
                      Tạm tính (chưa phí giao hàng):
                    </span>
                    <span className="text-2xl font-black text-red-600">
                      {formatVND(totalAmount)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Order/Consultation CTA */}
              <div className="mt-6 space-y-3">
                <button
                  type="button"
                  onClick={() => setShowCartReview(true)}
                  disabled={validPurchasableCount === 0}
                  className="group flex h-12 w-full cursor-pointer items-center justify-between rounded-[2px] bg-vnx-primary px-5 text-sm font-bold text-white shadow-md shadow-blue-600/20 transition hover:bg-vnx-primary-hover hover:shadow-lg active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none"
                >
                  <span className="flex items-center gap-3">
                    <ShoppingCart className="h-5 w-5" />
                    Tiếp tục đặt hàng
                  </span>
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                </button>

                <p className="text-left text-xs text-slate-500">
                  Thanh toán khi nhận hàng. Bạn xác nhận đơn và địa chỉ ở bước tiếp theo.
                </p>
              </div>

              {/* Service Commitments */}
              <div className="mt-6 border-t border-slate-100 pt-4 space-y-2 text-xs text-slate-500">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-vnx-primary" />
                  <span>Sản phẩm chính hãng 100%, bảo hành tiêu chuẩn</span>
                </div>
                <div className="flex items-center gap-2">
                  <Package className="h-4 w-4 text-vnx-primary" />
                  <span>Kiểm tra hàng trước khi thanh toán</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {showCartReview && (
        <div className="fixed inset-0 z-[120] grid place-items-center bg-slate-950/50 p-4">
          <section role="dialog" aria-modal="true" aria-labelledby="cart-review-title" className="flex max-h-[85dvh] w-full max-w-xl flex-col rounded-xl bg-white shadow-2xl">
            <header className="flex items-start justify-between gap-4 border-b border-slate-200 p-5">
              <div><h2 id="cart-review-title" className="text-lg font-bold text-slate-900">Kiểm tra giỏ hàng trước khi đặt</h2><p className="mt-1 text-sm text-slate-600">Vui lòng xác nhận số lượng và phiên bản/mẫu của từng sản phẩm.</p></div>
              <button type="button" aria-label="Đóng" onClick={() => setShowCartReview(false)} className="cursor-pointer rounded p-1 text-slate-500 hover:bg-slate-100"><X className="h-5 w-5" /></button>
            </header>
            <div className="min-h-0 space-y-2 overflow-y-auto p-4">
              {checkoutItems.map((item) => (
                <div key={item.product.variantId} className="rounded border border-slate-200 p-3">
                  {item.pcBuild && <p className="mb-1 text-xs font-bold text-vnx-primary">Bộ PC: {item.pcBuild.name}</p>}
                  <p className="text-sm font-semibold text-slate-900">{item.product.name}</p>
                  <div className="mt-1 flex flex-wrap justify-between gap-x-3 gap-y-1 text-xs text-slate-600">
                    <span>{item.product.variantName || "Phiên bản mặc định"}{item.product.sku ? ` · SKU: ${item.product.sku}` : ""}</span>
                    <span className="shrink-0 font-bold">Số lượng: {item.quantity}</span>
                  </div>
                </div>
              ))}
            </div>
            <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 p-4">
              <p className="text-sm font-semibold text-slate-700">Tổng {selectedQuantity} sản phẩm · {formatVND(totalAmount)}</p>
              <div className="flex gap-2">
                <button type="button" onClick={() => setShowCartReview(false)} className="h-10 cursor-pointer rounded border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">Kiểm tra lại</button>
                <button type="button" onClick={() => router.push("/thanh-toan/")} className="h-10 cursor-pointer rounded bg-vnx-primary px-4 text-sm font-bold text-white hover:bg-vnx-primary-hover">Đã kiểm tra, tiếp tục</button>
              </div>
            </footer>
          </section>
        </div>
      )}
    </main>
  );
}
