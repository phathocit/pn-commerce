"use client";

import { useCartStore } from "@/store/use-cart-store";
import { X, Minus, Plus, ShoppingBag, Trash2, ChevronDown } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { getImageSrc } from "@/lib/image-url";
import { toast } from "@/components/shared/toast";
import { Fragment, useState } from "react";

function formatPrice(amount: number) {
  return new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(amount);
}

export function CartDrawer() {
  const { items, isOpen, setIsOpen, updateQuantity, removeItem, getCartTotal, toggleSelectItem, toggleSelectAll } = useCartStore();
  const [collapsedBuilds, setCollapsedBuilds] = useState<Record<string, boolean>>({});
  const displayItems = [...items].sort((a, b) => (a.pcBuild?.id ?? `~${a.lineId ?? a.product.variantId}`).localeCompare(b.pcBuild?.id ?? `~${b.lineId ?? b.product.variantId}`));

  const handleQuantityChange = async (lineId: string, quantity: number, productName: string) => {
    const result = await updateQuantity(lineId, quantity);
    if (result.success) {
      toast.success(quantity <= 0 ? `Đã xóa ${productName} khỏi giỏ hàng.` : `Đã cập nhật số lượng ${productName}.`);
    } else if (result.message !== "Yêu cầu đã được thay thế") {
      toast.error(result.message || "Không thể cập nhật số lượng.");
    }
  };

  const handleRemove = async (lineId: string, productName: string) => {
    const result = await removeItem(lineId);
    if (result.success) toast.success(`Đã xóa ${productName} khỏi giỏ hàng.`);
    else toast.error(result.message || "Không thể xóa sản phẩm.");
  };

  // Avoid Zustand hydration mismatch with Next.js SSR
  const mounted = useHydrated();
  if (!mounted) return null;

  return (
    <>
      {/* Backdrop */}
      <div
        className={`fixed inset-0 z-[100] bg-slate-900/40 backdrop-blur-sm transition-opacity duration-300 ${
          isOpen ? "opacity-100" : "opacity-0 pointer-events-none"
        }`}
        onClick={() => setIsOpen(false)}
      />

      {/* Drawer panel */}
      <div
        className={`fixed inset-y-0 right-0 z-[110] flex w-[85vw] max-w-[340px] flex-col bg-white shadow-2xl transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] sm:w-full sm:max-w-md ${
          isOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-5">
          <div className="flex items-center gap-3">
            <ShoppingBag className="h-5 w-5 text-vnx-primary" />
            <h2 className="text-base font-black uppercase text-slate-900">Giỏ hàng của bạn</h2>
          </div>
          <button
            type="button"
            aria-label="Đóng giỏ hàng"
            onClick={() => setIsOpen(false)}
            className="flex h-9 w-9 items-center justify-center rounded-[2px] bg-slate-50 text-slate-500 transition-colors hover:bg-red-50 hover:text-red-500"
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>

        {/* Items */}
        <div className="flex-1 overflow-y-auto p-6">
          {items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <div className="mb-6 flex h-24 w-24 items-center justify-center rounded-full bg-slate-50 text-slate-200">
                <ShoppingBag className="h-10 w-10" />
              </div>
              <p className="text-base font-bold text-slate-800">Giỏ hàng đang trống</p>
              <p className="mt-2 text-xs text-slate-500">Hãy thêm vài sản phẩm công nghệ vào giỏ nhé!</p>
              <button
                onClick={() => setIsOpen(false)}
                className="mt-8 rounded-[2px] bg-vnx-primary px-8 py-3 text-xs font-bold text-white shadow-lg shadow-vnx-primary/30 transition-transform hover:scale-105"
              >
                Tiếp tục mua sắm
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-4">
                <input
                  type="checkbox"
                  aria-label="Chọn tất cả sản phẩm trong giỏ hàng"
                  className="h-4 w-4 cursor-pointer rounded border-slate-300 text-vnx-primary focus:ring-vnx-primary"
                  checked={items.every((item) => item.selected !== false)}
                  onChange={(e) => toggleSelectAll(e.target.checked)}
                />
                <span className="text-xs font-bold text-slate-700">
                  Chọn tất cả ({items.length} sản phẩm)
                </span>
              </div>
              <ul className="space-y-6">
                {displayItems.map((item, index) => {
                  const lineId = item.lineId ?? item.product.variantId;
                  const firstInBuild = Boolean(item.pcBuild) && displayItems[index - 1]?.pcBuild?.id !== item.pcBuild?.id;
                  const buildCount = item.pcBuild ? displayItems.filter((candidate) => candidate.pcBuild?.id === item.pcBuild?.id).length : 0;
                  const collapsed = item.pcBuild ? collapsedBuilds[item.pcBuild.id] : false;
                  return <Fragment key={lineId}>
                  {firstInBuild && item.pcBuild && <li className="-mx-4 border-y border-blue-100 bg-blue-50 px-4 py-2"><button type="button" aria-expanded={!collapsed} onClick={() => setCollapsedBuilds((current) => ({ ...current, [item.pcBuild!.id]: !current[item.pcBuild!.id] }))} className="flex w-full cursor-pointer items-center justify-between text-left text-xs font-bold text-vnx-primary"><span>{item.pcBuild.name} · {buildCount} linh kiện</span><ChevronDown className={`h-4 w-4 transition-transform ${collapsed ? '-rotate-90' : ''}`} /></button></li>}
                  {(!item.pcBuild || !collapsed) && <li className="flex gap-4 group items-start">
                    <div className="pt-2">
                      <input
                        type="checkbox"
                        aria-label={`Chọn ${item.product.name}${item.product.variantName ? `, phiên bản ${item.product.variantName}` : ""}`}
                        className="h-4 w-4 cursor-pointer rounded border-slate-300 text-vnx-primary focus:ring-vnx-primary"
                        checked={item.selected !== false}
                        onChange={(e) => toggleSelectItem(item.lineId ?? item.product.variantId, e.target.checked)}
                      />
                    </div>
                    {/* Thumbnail */}
                    <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-50 p-2">
                      {item.product.imageUrl ? (
                        <Image
                          src={getImageSrc(item.product.imageUrl)}
                          alt={item.product.name}
                          fill
                          className="object-contain"
                        />
                      ) : (
                        <div className="absolute inset-0 flex items-center justify-center text-slate-200">
                          <ShoppingBag className="h-8 w-8" />
                        </div>
                      )}
                    </div>
                    <div className="flex flex-1 flex-col">
                      {item.pcBuild && <p className="mb-1 text-xs font-bold text-vnx-primary">Bộ PC: {item.pcBuild.name}</p>}
                      <div className="flex justify-between gap-2">
                        <h3 className="line-clamp-2 text-xs font-bold text-slate-800">
                          <Link
                            href={item.product.slug ? `/${item.product.slug}/` : "#"}
                            onClick={() => setIsOpen(false)}
                            className="hover:text-vnx-primary transition-colors"
                          >
                            {item.product.name}
                          </Link>
                        </h3>
                        <button
                          type="button"
                          onClick={() => void handleRemove(item.lineId ?? item.product.variantId, item.product.name)}
                          aria-label={`Xóa ${item.product.name}${item.product.variantName ? `, phiên bản ${item.product.variantName}` : ""} khỏi giỏ hàng`}
                          className="text-slate-400 opacity-0 transition-all hover:text-red-500 group-hover:opacity-100"
                          title="Xóa sản phẩm"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                      {item.product.sku && (
                        <p className="text-xs text-slate-400">SKU: {item.product.sku}</p>
                      )}
                      <p className="mt-1 text-xs font-black text-red-600">
                        {item.product.price !== null
                          ? formatPrice(item.product.price)
                          : "Liên hệ báo giá"}
                      </p>
                      {/* Quantity controls */}
                      <div className="mt-3 flex items-center gap-4">
                        <div className="flex h-8 w-24 items-center justify-between rounded-[2px] border border-slate-200 bg-white">
                          <button
                            type="button"
                            aria-label={item.quantity <= 1
                              ? `Xóa ${item.product.name}${item.product.variantName ? `, phiên bản ${item.product.variantName}` : ""} khỏi giỏ hàng`
                              : `Giảm số lượng ${item.product.name}${item.product.variantName ? `, phiên bản ${item.product.variantName}` : ""}`}
                            className="flex h-full w-8 items-center justify-center text-slate-500 hover:text-slate-900"
                            onClick={() => void handleQuantityChange(item.lineId ?? item.product.variantId, item.quantity - 1, item.product.name)}
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="text-xs font-bold text-slate-800">{item.quantity}</span>
                          <button
                            type="button"
                            aria-label={`Tăng số lượng ${item.product.name}${item.product.variantName ? `, phiên bản ${item.product.variantName}` : ""}`}
                            className="flex h-full w-8 items-center justify-center text-slate-500 hover:text-slate-900"
                            onClick={() => void handleQuantityChange(item.lineId ?? item.product.variantId, item.quantity + 1, item.product.name)}
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </li>}
                  </Fragment>;
                })}
              </ul>
            </div>
          )}
        </div>

        {/* Footer */}
        {items.length > 0 && (
          <div className="border-t border-slate-100 bg-slate-50 p-6">
            <div className="flex items-center justify-between text-sm font-medium text-slate-600">
              <p>Tiền hàng (chưa VAT)</p>
              <p className="text-base font-black text-vnx-primary">{formatPrice(getCartTotal())}</p>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              VAT được cộng ở bước thanh toán; phí giao hàng tính theo tỉnh/thành.
            </p>
            <div className="mt-4 flex flex-col gap-2">
              <Link
                href="/gio-hang/"
                onClick={() => setIsOpen(false)}
                className="flex w-full items-center justify-center rounded-[2px] bg-vnx-primary px-6 py-3.5 text-xs font-bold text-white shadow-lg shadow-vnx-primary/30 transition-transform hover:scale-[1.02] hover:bg-vnx-primary-hover cursor-pointer"
              >
                Xem giỏ hàng & Đặt hàng ({items.filter((i) => i.selected !== false).length})
              </Link>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
