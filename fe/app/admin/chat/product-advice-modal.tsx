"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { X } from "lucide-react";
import { getAdminProduct, type AdminProduct } from "@/lib/api/admin";
import { getMediaUrl } from "@/lib/api/products";

const money = (value: string | number | null | undefined) => value == null
  ? "Liên hệ"
  : new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(Number(value));

const specificationValue = (item: NonNullable<AdminProduct["specifications"]>[number]) => {
  const value = item.selectOption?.label ?? item.selectOption?.value ?? item.valueText ?? item.valueNumber ?? (item.valueBoolean == null ? "" : item.valueBoolean ? "Có" : "Không");
  return value === "" ? "—" : `${value}${item.definition?.unit ? ` ${item.definition.unit}` : ""}`;
};

const conditionLabel: Record<string, string> = { NEW: "Mới", REFURBISHED: "Tân trang", USED: "Đã qua sử dụng" };

export function ProductAdviceModal({ productId, requestedVariantId, onClose }: { productId: string; requestedVariantId: string | null; onClose: () => void }) {
  const [product, setProduct] = useState<AdminProduct | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    getAdminProduct(productId)
      .then((result) => { if (active) setProduct(result); })
      .catch((cause: Error) => { if (active) setError(cause.message || "Không tải được thông tin sản phẩm."); });
    return () => { active = false; };
  }, [productId]);

  const variants = product?.variants ?? [];
  const orderedVariants = [...variants].sort((left, right) => Number(right.id === requestedVariantId) - Number(left.id === requestedVariantId));
  const requestedVariantExists = variants.some((variant) => variant.id === requestedVariantId);
  const images = [...(product?.images ?? [])].sort((a, b) => a.sortOrder - b.sortOrder);
  const categories = product?.categories?.map(({ category }) => category.name).join(", ") || "—";

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/55 p-3 sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="chat-product-preview-title" className="flex max-h-[94dvh] w-full max-w-5xl flex-col overflow-hidden rounded-[2px] bg-white shadow-2xl">
        <header className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 sm:px-6">
          <div className="min-w-0"><h2 id="chat-product-preview-title" className="text-lg font-bold text-slate-900">Kiểm tra sản phẩm</h2><p className="mt-0.5 text-xs text-slate-500">Thông tin hiện tại trong danh mục để hỗ trợ tư vấn khách.</p></div>
          <button type="button" aria-label="Đóng chi tiết sản phẩm" onClick={onClose} className="grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-[2px] text-slate-500 hover:bg-slate-100"><X size={18} /></button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          {!product && !error && <div aria-busy="true" className="grid gap-5 py-2 sm:grid-cols-[220px_1fr]"><div className="motion-safe:animate-pulse aspect-square rounded-[2px] bg-slate-100" /><div className="space-y-4"><div className="motion-safe:animate-pulse h-7 w-4/5 rounded bg-slate-200" /><div className="motion-safe:animate-pulse h-4 w-1/2 rounded bg-slate-100" /><div className="grid grid-cols-2 gap-3"><div className="motion-safe:animate-pulse h-20 rounded-[2px] bg-blue-50" /><div className="motion-safe:animate-pulse h-20 rounded-[2px] bg-emerald-50" /></div><div className="motion-safe:animate-pulse h-32 rounded-[2px] bg-slate-100" /></div></div>}
          {error && <p role="alert" className="rounded-[2px] border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{error}</p>}
          {product && <div className="space-y-5">
            <div className="grid gap-4 lg:grid-cols-[minmax(240px,0.8fr)_minmax(0,1.2fr)]">
              <div>
                {images[0] ? <div className="relative h-40 overflow-hidden rounded-[2px] border border-slate-200 bg-white sm:h-48 lg:h-56"><Image src={getMediaUrl(images[0].storageKey)} alt={images[0].alt || product.name} fill unoptimized className="object-contain p-3" /></div> : <div className="grid h-40 place-items-center rounded-[2px] border border-dashed border-slate-300 bg-slate-50 text-sm text-slate-400 sm:h-48 lg:h-56">Chưa có hình sản phẩm</div>}
              </div>
              <div className="min-w-0 rounded-[2px] border border-slate-200 p-3 sm:p-4">
                <div className="flex flex-wrap items-center gap-2"><span className={`rounded-[2px] px-2 py-1 text-xs font-semibold ${product.status === "PUBLISHED" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-700"}`}>{product.status === "PUBLISHED" ? "Đang hiển thị" : "Bản nháp"}</span><span className="text-xs text-slate-500">/{product.slug}/</span></div>
                <h3 className="mt-2 text-lg font-bold leading-snug text-slate-900">{product.name}</h3>
                <dl className="mt-2 grid grid-cols-[110px_minmax(0,1fr)] gap-x-3 gap-y-1 border-t border-slate-100 pt-2 text-sm"><dt className="text-slate-500">Thương hiệu</dt><dd className="font-medium text-slate-800">{product.brand?.name || "—"}</dd><dt className="text-slate-500">Loại sản phẩm</dt><dd className="font-medium text-slate-800">{product.productType?.name || "—"}</dd><dt className="text-slate-500">Danh mục</dt><dd className="font-medium text-slate-800">{categories}</dd><dt className="text-slate-500">VAT</dt><dd className="font-medium text-slate-800">{product.vatRate}% (giá chưa gồm VAT)</dd><dt className="text-slate-500">Phiên bản</dt><dd className="font-medium text-slate-800">{variants.length}</dd></dl>
              </div>
            </div>

            <section className="rounded-[2px] border border-slate-200">
              <div className="border-b border-slate-200 px-4 py-3"><h3 className="font-bold text-slate-900">Giá và tồn kho theo phiên bản</h3><p className="mt-0.5 text-xs text-slate-500">Tồn khả dụng = tồn thực tế trừ số lượng đang giữ cho đơn.</p></div>
              {!requestedVariantId && <p className="mx-3 mt-3 rounded-[2px] border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900">Khách chưa chọn phiên bản cụ thể.</p>}
              {requestedVariantId && !requestedVariantExists && <p className="mx-3 mt-3 rounded-[2px] border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900">Phiên bản khách chọn không còn trong danh sách hiện tại.</p>}
              {variants.length ? <div className="grid gap-3 p-3 sm:grid-cols-2">{orderedVariants.map((variant) => {
                const quantity = (variant.inventories ?? []).reduce((sum, row) => sum + row.quantity, 0);
                const reserved = (variant.inventories ?? []).reduce((sum, row) => sum + row.reservedQuantity, 0);
                const available = Math.max(0, quantity - reserved);
                const isRequestedVariant = variant.id === requestedVariantId;
                const options = variant.optionValues?.map(({ value }) => `${value.option.name}: ${value.value}`).join(" · ");
                const specs = variant.specifications?.map((item) => `${item.definition?.label ?? item.definition?.key}: ${item.selectOption?.label ?? item.selectOption?.value ?? item.valueText ?? item.valueNumber ?? "—"}${item.definition?.unit ? ` ${item.definition.unit}` : ""}`).join(" · ");
                const dimensions = [variant.shippingLengthCm, variant.shippingWidthCm, variant.shippingHeightCm].every((value) => value != null) ? `${variant.shippingLengthCm} × ${variant.shippingWidthCm} × ${variant.shippingHeightCm} cm` : null;
                return <article key={variant.id} className={`rounded-[2px] border p-4 ${isRequestedVariant ? "border-blue-500 bg-blue-50/40 ring-2 ring-blue-100" : "border-slate-200 bg-white"}`}>
                  <div className="flex flex-wrap items-start justify-between gap-2"><div><h4 className="text-base font-bold text-slate-900">{options || "Phiên bản mặc định"}</h4><p className="mt-1 text-xs text-slate-500">SKU: {variant.sku || "—"}{variant.isDefault ? " · Phiên bản mặc định" : ""}</p></div><div className="flex flex-wrap gap-1.5">{isRequestedVariant && <span className="rounded-[2px] bg-blue-700 px-2 py-1 text-xs font-bold text-white">Khách đang hỏi phiên bản này</span>}<span className={`rounded-[2px] px-2 py-1 text-xs font-semibold ${variant.status === "ACTIVE" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{variant.status === "ACTIVE" ? "Đang bán" : "Ngừng bán"}</span></div></div>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <div className="rounded-[2px] border border-rose-100 bg-rose-50/70 p-3"><p className="text-xs font-semibold text-rose-700">Giá bán</p><p className="mt-1 text-lg font-extrabold leading-tight text-rose-700">{variant.pricingMode === "CONTACT" ? "Liên hệ" : money(variant.salePrice ?? variant.price)}</p>{variant.salePrice != null && variant.price != null && Number(variant.salePrice) < Number(variant.price) && <del className="mt-0.5 block text-xs text-slate-500">{money(variant.price)}</del>}<p className="mt-1 text-xs text-rose-600">Chưa gồm VAT</p></div>
                    <div className={`rounded-[2px] border p-3 ${variant.inventoryMode === "TRACKED" && available > 0 ? "border-emerald-200 bg-emerald-50" : "border-amber-200 bg-amber-50"}`}><p className={`text-xs font-semibold ${variant.inventoryMode === "TRACKED" && available > 0 ? "text-emerald-800" : "text-amber-800"}`}>Số lượng khả dụng</p><p className={`mt-1 text-2xl font-extrabold leading-tight ${variant.inventoryMode === "TRACKED" && available > 0 ? "text-emerald-800" : "text-amber-800"}`}>{variant.inventoryMode === "TRACKED" ? available : "Theo yêu cầu"}</p>{variant.inventoryMode === "TRACKED" && <p className="mt-1 text-xs text-slate-600">{available > 0 ? "Có thể tư vấn đặt mua" : "Hiện không còn hàng khả dụng"}</p>}</div>
                  </div>
                  <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-slate-100 pt-3 text-xs"><dt className="text-slate-500">Tình trạng</dt><dd className="text-right font-medium text-slate-800">{conditionLabel[variant.condition] ?? variant.condition}</dd><dt className="text-slate-500">Tồn / đang giữ</dt><dd className="text-right font-medium text-slate-800">{variant.inventoryMode === "TRACKED" ? `${quantity} / ${reserved}` : "—"}</dd><dt className="text-slate-500">Khối lượng</dt><dd className="text-right font-medium text-slate-800">{variant.shippingWeightGrams ? `${variant.shippingWeightGrams} g` : "—"}</dd>{dimensions && <><dt className="text-slate-500">Kích thước đóng gói</dt><dd className="text-right font-medium text-slate-800">{dimensions}</dd></>}</dl>
                  {specs && <p className="mt-3 border-t border-slate-100 pt-3 text-xs leading-5 text-slate-600">{specs}</p>}{variant.conditionNote && <p className="mt-2 text-xs text-amber-700">{variant.conditionNote}</p>}
                </article>;
              })}</div> : <p className="p-4 text-sm text-slate-500">Sản phẩm chưa có phiên bản.</p>}
            </section>

            {product.specifications?.length ? <section className="rounded-[2px] border border-slate-200 p-4"><h3 className="font-bold text-slate-900">Thông số kỹ thuật</h3><dl className="mt-2 grid gap-x-6 sm:grid-cols-2">{product.specifications.map((item) => <div key={item.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-3 border-b border-slate-100 py-2 text-sm"><dt className="text-slate-500">{item.definition?.label ?? item.definition?.key ?? "Thông số"}</dt><dd className="font-medium text-slate-800">{specificationValue(item)}</dd></div>)}</dl></section> : null}
          </div>}
        </div>
      </section>
    </div>
  );
}
