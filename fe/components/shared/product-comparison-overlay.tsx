"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeftRight, Check, ChevronDown, LoaderCircle, Plus, Search, Trash2, X } from "lucide-react";
import { ProductComparisonModal } from "@/components/shared/product-comparison-modal";
import { getMediaUrl, type ApiProduct } from "@/lib/api/products";
import { getDisplayVariant, type CatalogCardProduct } from "@/lib/catalog-card-product";
import { useProductComparison } from "@/lib/hooks/use-product-comparison";
import { useHydrated } from "@/lib/hooks/use-hydrated";

type ProductType = { id: string; name: string; slug: string; count: number };

const quickTypeChoices = [
  { label: "RAM", aliases: ["ram", "bo nho trong", "memory"] },
  { label: "CPU", aliases: ["cpu", "vi xu ly", "processor"] },
  { label: "SSD", aliases: ["ssd", "o cung the ran"] },
  { label: "VGA", aliases: ["vga", "gpu", "card man hinh", "card do hoa"] },
  { label: "Main", aliases: ["mainboard", "motherboard", "bo mach chu"] },
  { label: "Nguồn máy tính", aliases: ["nguon may tinh", "power supply", "psu"] },
  { label: "Laptop", aliases: ["laptop", "may tinh xach tay"] },
  { label: "Màn hình", aliases: ["man hinh", "monitor"] },
];

function normalizeTypeName(value: string) {
  return value.toLocaleLowerCase("vi").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");
}

function toCardProduct(product: ApiProduct): CatalogCardProduct {
  const activeVariants = product.variants.filter((variant) => variant.status === "ACTIVE");
  const variant = activeVariants.length === 1 ? activeVariants[0] : activeVariants.length > 1 ? undefined : getDisplayVariant(product.variants, product.featuredVariantId);
  return {
    id: product.id,
    variantId: variant?.id,
    name: product.name,
    slug: product.slug,
    brand: product.brand?.name,
    category: product.categories?.[0]?.category?.name,
    productTypeId: product.productType?.id,
    productTypeName: product.productType?.name,
    productSpecifications: product.specifications,
    price: variant?.pricingMode === "FIXED" ? Number(variant.price) || 0 : 0,
    comparePrice: variant?.comparePrice != null ? Number(variant.comparePrice) : null,
    promotionEndsAt: variant?.promotionEndsAt,
    pricingMode: variant?.pricingMode ?? "CONTACT",
    specifications: variant?.specifications,
    variantLabel: variant?.optionValues?.map((item) => `${item.value.option.name}: ${item.value.value}`).join(" · ") || variant?.sku || undefined,
    images: product.images?.map((image) => getMediaUrl(image.storageKey)).filter(Boolean) ?? [],
    variants: product.variants,
  };
}

function withSelectedVariant(product: CatalogCardProduct, variantId: string): CatalogCardProduct {
  const variant = product.variants?.find((item) => item.id === variantId);
  if (!variant) return product;
  return {
    ...product,
    variantId: variant.id,
    variantLabel: variant.optionValues?.map((item) => `${item.value.option.name}: ${item.value.value}`).join(" · ") || variant.sku || undefined,
    price: variant.pricingMode === "FIXED" ? Number(variant.price) || 0 : 0,
    comparePrice: variant.comparePrice != null ? Number(variant.comparePrice) : null,
    promotionEndsAt: variant.promotionEndsAt,
    pricingMode: variant.pricingMode,
    specifications: variant.specifications,
  };
}

export function ProductComparisonOverlay({ productTypes }: { productTypes: ProductType[] }) {
  const mounted = useHydrated();
  const [products, setProducts] = useProductComparison();
  const [isOpen, setIsOpen] = useState(false);
  const [showComparison, setShowComparison] = useState(false);
  const [selectedType, setSelectedType] = useState("");
  const [typeQuery, setTypeQuery] = useState("");
  const [showTypeSuggestions, setShowTypeSuggestions] = useState(false);
  const [productQuery, setProductQuery] = useState("");
  const [debouncedProductQuery, setDebouncedProductQuery] = useState("");
  const [candidatePage, setCandidatePage] = useState(1);
  const [loadedCandidatePage, setLoadedCandidatePage] = useState(0);
  const [candidateTotalPages, setCandidateTotalPages] = useState(1);
  const [candidates, setCandidates] = useState<CatalogCardProduct[]>([]);
  const [candidatesKey, setCandidatesKey] = useState("");
  const [variantSelections, setVariantSelections] = useState<Record<string, string>>({});
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    const open = () => {
      setShowComparison(false);
      setLoadError("");
      const selectedProductType = products[0]?.productTypeId;
      const selected = productTypes.find((type) => type.id === selectedProductType);
      setSelectedType(selected?.slug ?? "");
      setTypeQuery(selected?.name ?? "");
      setProductQuery("");
      setDebouncedProductQuery("");
      setCandidatePage(1);
      setShowTypeSuggestions(false);
      setIsOpen(true);
    };
    window.addEventListener("vnx-open-product-comparison", open);
    return () => window.removeEventListener("vnx-open-product-comparison", open);
  }, [products, productTypes]);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setDebouncedProductQuery(productQuery.trim());
      setCandidatePage(1);
    }, 300);
    return () => window.clearTimeout(timeout);
  }, [productQuery]);

  useEffect(() => {
    if (!selectedType) return;
    const controller = new AbortController();
    const requestKey = `${selectedType}|${debouncedProductQuery}`;
    const params = new URLSearchParams({ productType: selectedType, page: String(candidatePage) });
    if (debouncedProductQuery) params.set("q", debouncedProductQuery);
    fetch(`/api/comparison-products/?${params.toString()}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Request failed");
        return response.json() as Promise<{ data: ApiProduct[]; meta?: { totalPages?: number } }>;
      })
      .then((result) => {
        const mapped = result.data.map(toCardProduct);
        setCandidates((current) => candidatePage === 1 ? mapped : [...current, ...mapped.filter((product) => !current.some((item) => String(item.id) === String(product.id)))]);
        setVariantSelections((current) => ({ ...current, ...Object.fromEntries(mapped.filter((product) => product.variantId).map((product) => [String(product.id), product.variantId!])) }));
        setCandidateTotalPages(result.meta?.totalPages ?? 1);
        setLoadedCandidatePage(candidatePage);
        setCandidatesKey(requestKey);
      })
      .catch(() => { if (!controller.signal.aborted) setLoadError("Không tải được sản phẩm. Vui lòng thử lại."); });
    return () => controller.abort();
  }, [selectedType, debouncedProductQuery, candidatePage]);

  useEffect(() => {
    if (!isOpen && !showComparison) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (showTypeSuggestions) setShowTypeSuggestions(false);
        else if (showComparison) setShowComparison(false);
        else setIsOpen(false);
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [isOpen, showComparison, showTypeSuggestions]);

  if (!mounted || !isOpen) return null;

  const close = () => { setIsOpen(false); setShowComparison(false); };
  const chooseProductType = (type: ProductType) => {
    setSelectedType(type.slug);
    setTypeQuery(type.name);
    setShowTypeSuggestions(false);
    setProductQuery("");
    setDebouncedProductQuery("");
    setCandidatePage(1);
    setCandidatesKey("");
    setLoadError("");
  };
  const toggleProduct = (product: CatalogCardProduct) => {
    const selected = products.some((item) => String(item.id) === String(product.id));
    if (selected) {
      const next = products.filter((item) => String(item.id) !== String(product.id));
      setProducts(next);
      if (!next.length) setSelectedType("");
    } else if (products.length < 3 && (!products.length || products[0].productTypeId === product.productTypeId)) {
      const variantId = variantSelections[String(product.id)] ?? product.variantId;
      const activeVariants = product.variants?.filter((variant) => variant.status === "ACTIVE") ?? [];
      if (activeVariants.length > 1 && !variantId) return;
      setProducts([...products, variantId ? withSelectedVariant(product, variantId) : product]);
    }
  };
  const requestKey = `${selectedType}|${debouncedProductQuery}`;
  const visibleCandidates = candidatesKey === requestKey ? candidates : [];
  const isLoadingCandidates = Boolean(selectedType && candidatesKey !== requestKey && !loadError);
  const isLoadingMore = candidatePage > loadedCandidatePage && !loadError;
  const quickTypes = quickTypeChoices.map((choice) => ({
    label: choice.label,
    type: productTypes.find((type) => {
      const name = normalizeTypeName(type.name);
      return choice.aliases.some((alias) => name.includes(alias));
    }),
  })).filter((choice): choice is { label: string; type: ProductType } => Boolean(choice.type));

  if (showComparison && products.length > 1) {
    return <ProductComparisonModal products={products} onClose={close} onBack={() => setShowComparison(false)} onRemove={(id) => {
      const next = products.filter((product) => String(product.id) !== String(id));
      setProducts(next);
      if (next.length < 2) setShowComparison(false);
    }} />;
  }

  return createPortal(
    <div className="fixed inset-0 z-[10020] flex items-center justify-center bg-slate-950/60 p-3 sm:p-5" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="comparison-picker-title" className="flex h-[min(760px,92dvh)] w-[min(672px,calc(100vw-24px))] flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
        <header className="flex shrink-0 items-center justify-between border-b border-slate-200 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5"><ArrowLeftRight className="h-5 w-5 text-vnx-primary" /><div><h2 id="comparison-picker-title" className="font-bold text-slate-900">Chọn sản phẩm để so sánh</h2><p className="text-xs text-slate-500">{products.length}/3 sản phẩm · Chọn cùng loại</p></div></div>
          <div className="flex items-center gap-1">
            {products.length > 0 && <button type="button" onClick={() => { setProducts([]); setVariantSelections({}); }} className="inline-flex h-9 cursor-pointer items-center gap-1 rounded px-2 text-xs font-semibold text-slate-600 hover:bg-red-50 hover:text-red-700 sm:px-3 sm:text-sm"><Trash2 className="h-4 w-4" /><span>Bỏ chọn tất cả</span></button>}
            <button type="button" aria-label="Đóng" onClick={close} className="grid h-9 w-9 cursor-pointer place-items-center rounded text-slate-500 hover:bg-slate-100"><X className="h-5 w-5" /></button>
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          {products.length > 0 && <div className="mb-5 flex flex-wrap gap-2">{products.map((product) => <span key={product.id} className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-[#dbe3d4] bg-[#edf7dc] py-1 pl-3 pr-1 text-xs font-semibold text-vnx-primary"><span className="max-w-48 truncate">{product.name}{product.variantLabel ? ` · ${product.variantLabel}` : ""}</span><button type="button" onClick={() => toggleProduct(product)} aria-label={`Bỏ ${product.name}`} className="grid h-6 w-6 shrink-0 place-items-center rounded-full hover:bg-[#e8ece3]"><X className="h-3.5 w-3.5" /></button></span>)}</div>}

          <label htmlFor="comparison-product-type" className="mb-2 block text-sm font-bold text-slate-800">Loại sản phẩm</label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="comparison-product-type"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={showTypeSuggestions}
              aria-controls="comparison-product-type-options"
              autoComplete="off"
              placeholder="Nhập để tìm loại sản phẩm..."
              value={typeQuery}
              onFocus={() => setShowTypeSuggestions(true)}
                onChange={(event) => {
                  setTypeQuery(event.target.value);
                  setSelectedType("");
                  setProductQuery("");
                  setLoadError("");
                  setShowTypeSuggestions(true);
                }}
              className="h-11 w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-10 text-sm text-slate-800 outline-none focus:border-vnx-primary focus:ring-2 focus:ring-vnx-primary/15"
            />
            <button type="button" aria-label="Hiện gợi ý loại sản phẩm" onClick={() => setShowTypeSuggestions((open) => !open)} className="absolute right-1 top-1 grid h-9 w-9 place-items-center rounded text-slate-500 hover:bg-slate-100"><ChevronDown className="h-4 w-4" /></button>
            <ul
              id="comparison-product-type-options"
              role="listbox"
              aria-hidden={!showTypeSuggestions}
              inert={!showTypeSuggestions}
              data-open={showTypeSuggestions}
              className={`dropdown-curtain absolute inset-x-0 top-full z-10 mt-1 max-h-56 origin-top overflow-y-auto rounded-md border border-slate-200 bg-white py-1 shadow-lg ${showTypeSuggestions ? "" : "pointer-events-none"}`}
            >
              {showTypeSuggestions && productTypes.filter((type) => type.name.toLocaleLowerCase("vi").includes(typeQuery.trim().toLocaleLowerCase("vi"))).map((type) => <li key={type.id} role="option" aria-selected={selectedType === type.slug}>
                <button type="button" onClick={() => chooseProductType(type)} className="flex w-full items-center justify-between px-3 py-2.5 text-left text-sm text-slate-700 hover:bg-[#edf7dc] hover:text-vnx-primary"><span>{type.name}</span><span className="ml-3 shrink-0 text-xs text-slate-400">{type.count}</span></button>
              </li>)}
              {showTypeSuggestions && !productTypes.some((type) => type.name.toLocaleLowerCase("vi").includes(typeQuery.trim().toLocaleLowerCase("vi"))) && <li className="px-3 py-3 text-sm text-slate-500">Không tìm thấy loại sản phẩm.</li>}
            </ul>
          </div>

          <div className="mt-4">
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Chọn nhanh</p>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {quickTypes.map(({ label, type }) => <button key={type.id} type="button" onClick={() => chooseProductType(type)} className={`flex min-h-12 items-center justify-between gap-1 rounded-md border px-2.5 text-left transition ${selectedType === type.slug ? "border-vnx-primary bg-[#edf7dc] text-vnx-primary" : "border-slate-200 bg-white text-slate-700 hover:border-[#a8b7a1] hover:bg-[#edf7dc]"}`}><span className="text-xs font-bold">{label}</span><span className="text-xs text-slate-400">{type.count}</span></button>)}
            </div>
          </div>

          {loadError ? <p role="alert" className="mt-4 text-sm text-red-600">{loadError}</p> : null}
          {selectedType && <div className="relative mt-4">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input value={productQuery} onChange={(event) => { setProductQuery(event.target.value); setLoadError(""); }} placeholder="Tìm tên sản phẩm hoặc SKU..." aria-label="Tìm sản phẩm theo tên hoặc SKU" className="h-10 w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 text-sm outline-none focus:border-vnx-primary focus:ring-2 focus:ring-vnx-primary/15" />
          </div>}
          {isLoadingCandidates ? <div className="flex justify-center py-10"><LoaderCircle className="h-6 w-6 animate-spin text-vnx-primary" /></div> : selectedType ? (
            visibleCandidates.length ? <ul className="mt-4 grid grid-cols-2 gap-2">{visibleCandidates.map((product) => {
              const selected = products.some((item) => String(item.id) === String(product.id));
              const disabled = !selected && (products.length >= 3 || (!!products.length && products[0].productTypeId !== product.productTypeId));
              return <li key={product.id} className="flex min-w-0 flex-col rounded-md border border-slate-200 p-2.5">
                <div className="flex min-w-0 items-center gap-2">
                  <div className="relative h-12 w-12 shrink-0">{product.images[0] ? <Image src={product.images[0]} alt="" fill sizes="48px" className="object-contain" /> : null}</div>
                  <p title={product.name} className="line-clamp-2 min-w-0 text-xs font-semibold leading-4 text-slate-800">{product.name}</p>
                </div>
                {(() => {
                  const activeVariants = product.variants?.filter((variant) => variant.status === "ACTIVE") ?? [];
                  const currentSelection = products.find((item) => String(item.id) === String(product.id));
                  const variantId = currentSelection?.variantId ?? variantSelections[String(product.id)] ?? product.variantId ?? "";
                  const variant = activeVariants.find((item) => item.id === variantId);
                  const variantRequired = activeVariants.length > 1;
                  const price = variant ? (variant.pricingMode === "FIXED" ? Number(variant.price) || 0 : 0) : product.price;
                  return <>
                    {variantRequired && <select aria-label={`Chọn phiên bản ${product.name}`} value={variantId} disabled={selected} onChange={(event) => setVariantSelections((current) => ({ ...current, [String(product.id)]: event.target.value }))} className="mt-2 h-8 w-full rounded border border-slate-200 bg-white px-2 text-xs text-slate-700"><option value="">Chọn phiên bản</option>{activeVariants.map((item, index) => <option key={item.id} value={item.id}>{item.optionValues?.map((option) => `${option.value.option.name}: ${option.value.value}`).join(" · ") || item.sku || `Phiên bản ${index + 1}`}</option>)}</select>}
                    <p className="mt-1 truncate text-xs font-bold text-red-600">{variantRequired && !variant ? "Chọn phiên bản" : price <= 0 ? "Liên hệ" : new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(price)}</p>
                    <button type="button" disabled={disabled || (!selected && variantRequired && !variantId)} onClick={() => toggleProduct(product)} className={`mt-2 inline-flex h-8 w-full items-center justify-center gap-1 rounded px-2 text-xs font-bold ${selected ? "bg-[#edf7dc] text-vnx-primary" : disabled || (variantRequired && !variantId) ? "cursor-not-allowed bg-slate-100 text-slate-400" : "bg-vnx-primary text-white hover:bg-[#34483c]"}`}>{selected ? <><Check className="h-3.5 w-3.5" />Đã chọn</> : <><Plus className="h-3.5 w-3.5" />Chọn</>}</button>
                  </>;
                })()}
              </li>;
            })}</ul> : <p className="py-10 text-center text-sm text-slate-500">{debouncedProductQuery ? "Không tìm thấy sản phẩm phù hợp." : "Loại này hiện chưa có sản phẩm."}</p>
          ) : <div className="py-10 text-center text-sm text-slate-500">Chọn loại sản phẩm để xem danh sách có thể so sánh.</div>}
          {selectedType && visibleCandidates.length > 0 && candidatePage < candidateTotalPages && <div className="flex justify-center py-4">
            <button type="button" disabled={isLoadingMore} onClick={() => { setLoadError(""); setCandidatePage((current) => current + 1); }} className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border border-[#dbe3d4] px-4 text-sm font-semibold text-vnx-primary hover:bg-[#edf7dc] disabled:cursor-wait disabled:opacity-60">
              {isLoadingMore && <LoaderCircle className="h-4 w-4 animate-spin" />}Tải thêm sản phẩm
            </button>
          </div>}
        </div>

        <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 sm:px-6">
          <Link href="/san-pham/" onClick={close} className="text-xs font-semibold text-vnx-primary hover:underline">Xem tất cả sản phẩm</Link>
          <button type="button" disabled={products.length < 2} onClick={() => setShowComparison(true)} className="inline-flex h-10 items-center gap-2 rounded bg-vnx-primary px-4 text-sm font-bold text-white hover:bg-[#34483c] disabled:cursor-not-allowed disabled:bg-slate-300"><ArrowLeftRight className="h-4 w-4" />So sánh ({products.length})</button>
        </footer>
      </section>
    </div>,
    document.body,
  );
}
