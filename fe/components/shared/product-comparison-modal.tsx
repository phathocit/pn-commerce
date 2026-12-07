"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { ArrowLeft, CreditCard, ShoppingCart, X } from "lucide-react";
import { getAvailableQuantity, type ApiProductSpecification } from "@/lib/api/products";
import { formatPrice, type CatalogCardProduct } from "@/lib/catalog-card-product";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { useCartStore } from "@/store/use-cart-store";

type Props = {
  products: CatalogCardProduct[];
  onClose: () => void;
  onRemove: (productId: string | number) => void;
  onBack?: () => void;
};

type SpecRow = {
  key: string;
  label: string;
  group: string;
  groupOrder: number;
  values: string[];
  different: boolean;
  uncertain: boolean;
};

type ComparableValue =
  | { type: "missing" }
  | { type: "text" | "select" | "boolean"; value: string }
  | { type: "number"; coefficient: string; negative: boolean; scale: number; unit: string; dimension?: string; factor?: number }
  | null;

const units: Record<string, { dimension: string; factor: number }> = {
  Hz: { dimension: "frequency", factor: 1 }, kHz: { dimension: "frequency", factor: 1_000 }, MHz: { dimension: "frequency", factor: 1_000_000 }, GHz: { dimension: "frequency", factor: 1_000_000_000 },
  mm: { dimension: "length", factor: 1_000 }, cm: { dimension: "length", factor: 10_000 }, m: { dimension: "length", factor: 1_000_000 }, km: { dimension: "length", factor: 1_000_000_000 },
  inch: { dimension: "length", factor: 25_400 }, inches: { dimension: "length", factor: 25_400 }, in: { dimension: "length", factor: 25_400 }, '"': { dimension: "length", factor: 25_400 },
  mg: { dimension: "mass", factor: 1 }, g: { dimension: "mass", factor: 1_000 }, kg: { dimension: "mass", factor: 1_000_000 },
  mW: { dimension: "power", factor: 1 }, W: { dimension: "power", factor: 1_000 }, kW: { dimension: "power", factor: 1_000_000 },
  mV: { dimension: "voltage", factor: 1 }, V: { dimension: "voltage", factor: 1_000 },
  B: { dimension: "storage", factor: 1 }, KB: { dimension: "storage", factor: 1_000 }, MB: { dimension: "storage", factor: 1_000_000 }, GB: { dimension: "storage", factor: 1_000_000_000 }, TB: { dimension: "storage", factor: 1_000_000_000_000 },
  KiB: { dimension: "storage", factor: 1_024 }, MiB: { dimension: "storage", factor: 1_048_576 }, GiB: { dimension: "storage", factor: 1_073_741_824 }, TiB: { dimension: "storage", factor: 1_099_511_627_776 },
};

function specificationValue(specification: ApiProductSpecification) {
  if (specification.definition.dataType === "NUMBER" && specification.valueNumber != null) {
    return `${specification.valueNumber}${specification.definition.unit ? ` ${specification.definition.unit}` : ""}`;
  }
  if (specification.selectOption) return specification.selectOption.label || specification.selectOption.value;
  if (specification.optionValues?.length) {
    return specification.optionValues.map(({ specificationOption }) => specificationOption.label || specificationOption.value).join(", ");
  }
  if (specification.valueText) return specification.valueText;
  if (specification.valueNumber != null) {
    return `${specification.valueNumber}${specification.definition.unit ? ` ${specification.definition.unit}` : ""}`;
  }
  if (specification.valueBoolean != null) return specification.valueBoolean ? "Có" : "Không";
  return "Chưa có dữ liệu";
}

function parseDecimal(value: string | number) {
  const match = String(value).trim().match(/^([+-]?)(\d+)(?:\.(\d+))?$/);
  if (!match) return null;
  let coefficient = `${match[2]}${match[3] ?? ""}`.replace(/^0+/, "") || "0";
  let scale = match[3]?.length ?? 0;
  while (scale > 0 && coefficient.endsWith("0")) {
    coefficient = coefficient.slice(0, -1);
    scale -= 1;
  }
  return { coefficient, negative: match[1] === "-" && coefficient !== "0", scale };
}

function multiplyDigits(value: string, factor: number) {
  let carry = 0;
  let result = "";
  for (let index = value.length - 1; index >= 0; index -= 1) {
    const product = Number(value[index]) * factor + carry;
    result = String(product % 10) + result;
    carry = Math.floor(product / 10);
  }
  while (carry > 0) {
    result = String(carry % 10) + result;
    carry = Math.floor(carry / 10);
  }
  return result.replace(/^0+/, "") || "0";
}

function sameDecimal(left: { coefficient: string; negative: boolean; scale: number }, right: { coefficient: string; negative: boolean; scale: number }) {
  if (left.negative !== right.negative) return false;
  const scale = Math.max(left.scale, right.scale);
  return `${left.coefficient}${"0".repeat(scale - left.scale)}` === `${right.coefficient}${"0".repeat(scale - right.scale)}`;
}

function normalizeTextValue(rawValue?: string | null): ComparableValue {
  const value = rawValue?.normalize("NFKC").trim().replace(/\s+/g, " ");
  const quantity = value?.match(/^([+-]?\d+(?:\.\d+)?)(?:\s*)(.*)$/);
  if (quantity) {
    const number = parseDecimal(quantity[1]);
    if (!number) return null;
    const unit = quantity[2].trim().replace(/\s+/g, "");
    const conversion = units[unit];
    return { type: "number", ...number, unit, ...(conversion ? { dimension: conversion.dimension, factor: conversion.factor } : {}) };
  }
  const normalized = value?.toLocaleLowerCase("vi");
  return normalized ? { type: "text", value: normalized } : { type: "missing" };
}

function normalizeSpecification(specification?: ApiProductSpecification): ComparableValue {
  if (!specification) return { type: "missing" };
  switch (specification.definition.dataType) {
    case "NUMBER": {
      if (specification.valueNumber == null) return null;
      const number = parseDecimal(specification.valueNumber);
      if (!number) return null;
      const unit = (specification.definition.unit ?? "").normalize("NFKC").trim().replace(/\s+/g, "");
      const conversion = units[unit];
      return { type: "number", ...number, unit, ...(conversion ? { dimension: conversion.dimension, factor: conversion.factor } : {}) };
    }
    case "BOOLEAN":
      return specification.valueBoolean == null ? null : { type: "boolean", value: String(specification.valueBoolean) };
    case "SELECT": {
      const values = specification.optionValues?.length
        ? specification.optionValues.map(({ specificationOption }) => specificationOption.id || specificationOption.value)
        : specification.selectOption ? [specification.selectOption.id || specification.selectOption.value] : [];
      return values.length ? { type: "select", value: [...values].sort().join("|") } : null;
    }
    case "TEXT":
      return normalizeTextValue(specification.valueText);
    default:
      return null;
  }
}

function compareValues(left: ComparableValue, right: ComparableValue): boolean | null {
  if (!left || !right) return null;
  if (left.type === "missing" || right.type === "missing") return left.type === right.type ? true : null;
  if (left.type !== right.type) return null;
  if (left.type !== "number" && right.type !== "number") return left.value === right.value;
  if (left.type !== "number" || right.type !== "number") return null;
  if (left.unit === right.unit) return sameDecimal(left, right);
  if (!left.dimension || left.dimension !== right.dimension || !left.factor || !right.factor) return null;
  return sameDecimal(
    { ...left, coefficient: multiplyDigits(left.coefficient, left.factor) },
    { ...right, coefficient: multiplyDigits(right.coefficient, right.factor) },
  );
}

function productSpecifications(product: CatalogCardProduct) {
  const merged = new Map<string, ApiProductSpecification>();
  for (const specification of product.productSpecifications ?? []) merged.set(specification.definition.id, specification);
  for (const specification of product.specifications ?? []) merged.set(specification.definition.id, specification);
  return [...merged.values()];
}

function variantLabel(product: CatalogCardProduct) {
  const variant = product.variants?.find((item) => item.id === product.variantId);
  return variant?.optionValues?.map((item) => `${item.value.option.name}: ${item.value.value}`).join(" · ") || variant?.sku || null;
}

function stockLabel(product: CatalogCardProduct) {
  const variant = product.variants?.find((item) => item.id === product.variantId);
  if (!variant || variant.pricingMode === "CONTACT") return "Liên hệ";
  if (variant.inventoryMode === "ORDER_ON_REQUEST") return "Đặt hàng";
  const quantity = getAvailableQuantity(variant);
  return quantity > 0 ? `Còn hàng (${quantity})` : "Hết hàng";
}

export function ProductComparisonModal({ products, onClose, onRemove, onBack }: Props) {
  const router = useRouter();
  const addItem = useCartStore((state) => state.addItem);
  const prepareBuyNow = useCartStore((state) => state.prepareBuyNow);
  const mounted = useHydrated();
  const [showAllSpecs, setShowAllSpecs] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const specRows = useMemo<SpecRow[]>(() => {
    const allSpecs = products.map(productSpecifications);
    const byKey = new Map<string, { label: string; group: string; groupOrder: number }>();
    for (const specifications of allSpecs) {
      for (const specification of specifications) {
        byKey.set(specification.definition.id, {
          label: specification.definition.label,
          group: specification.definition.group?.name ?? "Thông số kỹ thuật",
          groupOrder: specification.definition.group?.sortOrder ?? Number.MAX_SAFE_INTEGER,
        });
      }
    }
    return [...byKey.entries()]
      .map(([key, meta]) => {
        const specifications = allSpecs.map((productSpecs) => productSpecs.find((item) => item.definition.id === key));
        const values = specifications.map((specification) => specification ? specificationValue(specification) : "Chưa có dữ liệu");
        const normalized = specifications.map(normalizeSpecification);
        let uncertain = false;
        let different = false;
        for (let left = 0; left < normalized.length; left += 1) {
          for (let right = left + 1; right < normalized.length; right += 1) {
            const equal = compareValues(normalized[left], normalized[right]);
            if (equal === null) uncertain = true;
            else if (!equal) different = true;
          }
        }
        return { key, ...meta, values, different, uncertain };
      })
      .sort((left, right) => left.groupOrder - right.groupOrder || left.group.localeCompare(right.group, "vi") || left.label.localeCompare(right.label, "vi"));
  }, [products]);
  const rowsToShow = showAllSpecs ? specRows : specRows.filter((row) => row.different || row.uncertain);
  const comparableRows = rowsToShow.filter((row) => !row.uncertain);
  const uncertainRows = rowsToShow.filter((row) => row.uncertain);
  const groups = [...new Set(comparableRows.map((row) => row.group))];

  const handlePurchase = async (product: CatalogCardProduct, buyNow: boolean) => {
    const variant = product.variants?.find((item) => item.id === product.variantId);
    const price = variant?.pricingMode === "FIXED" ? Number(variant.price) || 0 : product.price;
    if (!price || (variant?.pricingMode ?? product.pricingMode) === "CONTACT") return;
    const variantName = variant?.optionValues?.map((item) => `${item.value.option.name}: ${item.value.value}`).join(" · ") || variant?.sku || null;
    setBusyAction(`${product.id}:${buyNow ? "buy" : "add"}`);
    const cartProduct = {
      id: String(product.id),
      variantId: variant?.id || String(product.id),
      name: product.name,
      slug: product.slug,
      imageUrl: product.images[0],
      price,
      sku: variant?.sku,
      variantName,
    };
    const result = buyNow ? await prepareBuyNow(cartProduct) : await addItem(cartProduct);
    setBusyAction(null);
    if (result.success && buyNow) {
      onClose();
      router.push("/gio-hang/");
    }
  };

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
        return;
      }
      if (event.key !== "Tab" || !dialogRef.current) return;
      const focusable = Array.from(dialogRef.current.querySelectorAll<HTMLElement>("button:not(:disabled), a[href], input:not(:disabled), [tabindex]:not([tabindex='-1'])"));
      if (!focusable.length) {
        event.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener("keydown", handleKeyDown);
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [onClose]);

  if (!mounted) return null;

  return createPortal(
    <div className="fixed inset-0 z-[10020] flex items-center justify-center bg-slate-950/60 p-3 sm:p-4">
      <section ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="product-comparison-title" className="flex h-[min(88dvh,760px)] w-full max-w-[1440px] flex-col overflow-hidden rounded-[4px] bg-white shadow-2xl sm:h-[min(92dvh,920px)] sm:rounded-xl">
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-3 py-2.5 sm:gap-4 sm:px-6 sm:py-4">
          <div>
            <h2 id="product-comparison-title" className="text-sm font-bold text-slate-900 sm:text-xl">So sánh sản phẩm</h2>
            <p className="mt-0.5 text-[11px] text-slate-500 sm:text-xs">{products[0]?.productTypeName ?? "Cùng loại sản phẩm"} · {products.length} sản phẩm</p>
          </div>
          <button ref={closeButtonRef} type="button" onClick={onClose} aria-label="Đóng bảng so sánh" className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-[4px] text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-vnx-primary sm:h-9 sm:w-9 sm:rounded-md">
            <X className="h-4 w-4 sm:h-5 sm:w-5" />
          </button>
        </header>

        <div className="flex shrink-0 flex-col items-start gap-2 border-b border-slate-100 px-3 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:px-6 sm:py-2.5">
          <p className="text-[11px] text-slate-500 sm:text-xs">Đang so sánh phiên bản và giá hiển thị trên thẻ sản phẩm.</p>
          <label className="flex shrink-0 cursor-pointer items-center gap-2 text-[11px] font-semibold text-slate-700 sm:text-xs">
            <input type="checkbox" checked={!showAllSpecs} onChange={(event) => setShowAllSpecs(!event.currentTarget.checked)} className="h-4 w-4 accent-vnx-primary" />
            Chỉ hiện thông số khác nhau
          </label>
        </div>

        <div className="min-h-0 flex-1 overflow-auto">
          <table className={`w-full table-fixed border-separate border-spacing-0 text-left text-sm ${products.length === 1 ? "min-w-[214px]" : products.length === 2 ? "min-w-[348px]" : "min-w-[482px]"} sm:min-w-[760px]`}>
            <colgroup>
              <col className="w-20 sm:w-52" />
              {products.map((product) => <col key={product.id} className="w-[134px] sm:w-auto" />)}
            </colgroup>
            <thead className="sticky top-0 z-20 bg-white shadow-sm">
              <tr>
                <th className="sticky left-0 z-30 border-b border-r border-slate-200 bg-slate-50 p-3 align-top">Sản phẩm</th>
                {products.map((product) => {
                  const selectedVariant = variantLabel(product);
                  const variant = product.variants?.find((item) => item.id === product.variantId);
                  const price = variant?.pricingMode === "FIXED" ? Number(variant.price) || 0 : product.price;
                  const comparePrice = variant?.comparePrice != null ? Number(variant.comparePrice) : product.comparePrice;
                  const pricingMode = variant?.pricingMode ?? product.pricingMode;
                  const unavailable = variant?.inventoryMode === "TRACKED" && getAvailableQuantity(variant) <= 0;
                  const isContact = pricingMode === "CONTACT" || price <= 0;
                  return (
                    <th key={product.id} className="border-b border-r border-slate-200 bg-white p-1 align-top last:border-r-0 sm:p-3">
                      <div className="flex h-5 justify-end sm:h-6">
                        <button type="button" onClick={() => onRemove(product.id)} aria-label={`Bỏ ${product.name} khỏi so sánh`} className="grid h-6 w-6 place-items-center rounded text-slate-400 hover:bg-red-50 hover:text-red-600 focus-visible:outline-2 focus-visible:outline-vnx-primary">
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="relative mx-auto aspect-square w-14 sm:w-24">
                        {product.images[0] ? <Image src={product.images[0]} alt={product.name} fill sizes="96px" className="object-contain" /> : <div className="grid h-full place-items-center text-xs text-slate-400">Chưa có ảnh</div>}
                      </div>
                      <p className="mt-1 h-4 truncate text-[10px] font-semibold uppercase text-vnx-primary sm:text-xs">{product.brand}</p>
                      <p className="line-clamp-2 h-8 text-xs font-bold leading-4 text-slate-900 sm:h-10 sm:text-sm sm:leading-5">{product.name}</p>
                      <p className="mt-1 h-4 truncate text-[10px] font-medium text-slate-500 sm:text-xs">{selectedVariant || " "}</p>
                      <div className="flex min-h-8 flex-col justify-center gap-1 sm:h-8 sm:flex-row sm:items-center sm:gap-1.5">
                        {isContact ? <p className="w-full text-center text-[10px] font-bold text-slate-500 sm:text-xs">Giá chưa niêm yết</p> : <>
                          <p className="truncate text-[10px] font-bold text-red-600 sm:min-w-0 sm:flex-1 sm:text-xs">{formatPrice(price)}</p>
                          <div className="flex gap-1 sm:contents">
                            <button type="button" aria-label={`Thêm ${product.name} vào giỏ`} onClick={() => void handlePurchase(product, false)} disabled={Boolean(busyAction) || unavailable} className="inline-flex h-7 min-w-0 flex-1 cursor-pointer items-center justify-center gap-1 rounded bg-[#edf7dc] px-1 text-xs font-bold text-vnx-primary hover:bg-[#e8ece3] disabled:cursor-not-allowed disabled:opacity-50 sm:h-8 sm:flex-none sm:gap-1 sm:px-2"><ShoppingCart className="h-3.5 w-3.5 shrink-0" /><span className="hidden sm:inline">Thêm</span></button>
                            <button type="button" aria-label={`Mua ngay ${product.name}`} onClick={() => void handlePurchase(product, true)} disabled={Boolean(busyAction) || unavailable} className="inline-flex h-7 min-w-0 flex-1 cursor-pointer items-center justify-center gap-1 rounded bg-vnx-primary px-1 text-xs font-bold text-white hover:bg-[#34483c] disabled:cursor-not-allowed disabled:opacity-50 sm:h-8 sm:flex-none sm:px-2"><CreditCard className="h-3.5 w-3.5 shrink-0" /><span className="hidden sm:inline">Mua ngay</span></button>
                          </div>
                        </>}
                      </div>
                      <div className="h-4 text-xs text-slate-400">{comparePrice != null && comparePrice > price ? <del>{formatPrice(comparePrice)}</del> : <span aria-hidden="true"> </span>}</div>
                      <p className={`h-4 text-xs font-semibold ${stockLabel(product).startsWith("Còn") ? "text-emerald-700" : "text-slate-500"}`}>{["Đặt hàng", "Liên hệ"].includes(stockLabel(product)) ? " " : stockLabel(product)}</p>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row" className="sticky left-0 z-10 border-b border-r border-slate-200 bg-slate-50 p-3 font-semibold">Thương hiệu</th>
                {products.map((product) => <td key={product.id} className="border-b border-r border-slate-100 p-3 last:border-r-0">{product.brand || "—"}</td>)}
              </tr>
              <tr>
                <th scope="row" className="sticky left-0 z-10 border-b border-r border-slate-200 bg-slate-50 p-3 font-semibold">Tình trạng hàng</th>
                {products.map((product) => <td key={product.id} className="border-b border-r border-slate-100 p-3 last:border-r-0">{stockLabel(product)}</td>)}
              </tr>
              {groups.map((group) => (
                <Fragment key={`group-${group}`}>
                  {group !== "Thông số kỹ thuật" && <tr><th colSpan={products.length + 1} className="border-b border-slate-200 bg-slate-100 px-3 py-2 text-xs font-bold uppercase tracking-wide text-slate-600">{group}</th></tr>}
                  {comparableRows.filter((row) => row.group === group).map((row) => (
                    <tr key={row.key}>
                      <th scope="row" className="sticky left-0 z-10 border-b border-r border-slate-200 bg-slate-50 p-3 font-medium text-slate-600">{row.label}</th>
                      {row.values.map((value, index) => <td key={`${row.key}-${products[index]?.id}`} className={`border-b border-r border-slate-100 p-3 last:border-r-0 ${row.different ? "font-semibold text-slate-900" : "text-slate-600"}`}>{value}</td>)}
                    </tr>
                  ))}
                </Fragment>
              ))}
              {uncertainRows.length > 0 && <>
                <tr><th colSpan={products.length + 1} className="border-b border-amber-200 bg-amber-100 px-3 py-2 text-xs font-bold uppercase tracking-wide text-amber-900">Chưa đủ quy tắc để kết luận · vui lòng tự đối chiếu</th></tr>
                {uncertainRows.map((row) => <tr key={row.key}>
                  <th scope="row" className="sticky left-0 z-10 border-b border-r border-amber-200 bg-amber-50 p-3 font-medium text-amber-900">{row.label}</th>
                  {row.values.map((value, index) => <td key={`${row.key}-${products[index]?.id}`} className="border-b border-r border-amber-200 bg-amber-50/60 p-3 text-amber-950 last:border-r-0">{value}</td>)}
                </tr>)}
              </>}
              {!rowsToShow.length && <tr><td colSpan={products.length + 1} className="p-8 text-center text-sm text-slate-500">Các sản phẩm không có thông số khác nhau.</td></tr>}
            </tbody>
          </table>
        </div>

        <footer className="flex shrink-0 items-center justify-between gap-2 border-t border-slate-200 bg-white px-3 py-2 sm:px-6 sm:py-3">
          {onBack ? <button type="button" onClick={onBack} className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded border border-[#dbe3d4] px-2.5 text-xs font-semibold text-vnx-primary hover:bg-[#edf7dc] sm:h-10 sm:gap-2 sm:px-4 sm:text-sm"><ArrowLeft className="h-3.5 w-3.5 sm:h-4 sm:w-4" /><span className="sm:hidden">Quay lại</span><span className="hidden sm:inline">Quay lại chọn sản phẩm</span></button> : <span />}
          <button type="button" onClick={onClose} className="h-9 cursor-pointer rounded border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:h-10 sm:px-5 sm:text-sm">Đóng</button>
        </footer>
      </section>
    </div>,
    document.body,
  );
}
