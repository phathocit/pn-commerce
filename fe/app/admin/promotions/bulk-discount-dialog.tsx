"use client";

import { useEffect, useMemo, useState } from "react";
import { ApiError } from "@/lib/http/api-error";
import { confirmAdminModalClose } from "@/lib/confirm-admin-modal-close";
import {
  createProductDiscountCampaign,
  getBulkDiscountCategories,
  searchBulkDiscountProducts,
  type BulkDiscountCategory,
  type BulkDiscountProduct,
  type BulkDiscountVariant,
  type PromotionPage,
} from "@/lib/api/promotions";
import { ChevronDown, X } from "lucide-react";

type SelectedVariant = BulkDiscountVariant & { product: { id: string; name: string; categoryIds: string[] } };
const vnd = (value: number | null) => value == null ? "—" : `${new Intl.NumberFormat("vi-VN").format(value)} ₫`;
const digitsOnly = (value: string) => value.replace(/\D/g, "");
const minuteOfDay = (value: string) => { const [hour, minute] = value.split(":").map(Number); return hour * 60 + minute; };
const vnDate = (date = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
const vnBoundaryIso = (date: string, end = false) => {
  const value = new Date(`${date}T00:00:00.000+07:00`);
  if (end) value.setUTCDate(value.getUTCDate() + 1);
  return value.toISOString();
};
const versionLabel = (variant: BulkDiscountVariant) => variant.optionValues.map(({ value }) => `${value.option.name}: ${value.value}`).join(" · ") || variant.sku || "Phiên bản mặc định";
const isEligible = (variant: BulkDiscountVariant) => variant.status === "ACTIVE" && variant.pricingMode === "FIXED" && Number(variant.price) > 0;
const inPeriod = (discount: BulkDiscountVariant["discounts"][number], start: string, end: string) => discount.status === "ACTIVE" && new Date(discount.startAt) < new Date(end) && (!discount.endAt || new Date(discount.endAt) > new Date(start));

export function BulkDiscountDialog({ onClose, onSaved }: { onClose: () => void; onSaved: (name: string) => void }) {
  const [step, setStep] = useState<1 | 2>(1);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [categories, setCategories] = useState<BulkDiscountCategory[]>([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [results, setResults] = useState<PromotionPage<BulkDiscountProduct> | null>(null);
  const [loading, setLoading] = useState(true);
  const [expandedCategory, setExpandedCategory] = useState<string | null>(null);
  const [expandedProduct, setExpandedProduct] = useState<string | null>(null);
  const [selected, setSelected] = useState<Map<string, SelectedVariant>>(() => new Map());
  const [name, setName] = useState("");
  const [type, setType] = useState<"PERCENTAGE" | "FIXED">("PERCENTAGE");
  const [value, setValue] = useState("");
  const [scheduleType, setScheduleType] = useState<"DATE_RANGE" | "DAILY_WINDOW">("DATE_RANGE");
  const [startDate, setStartDate] = useState(vnDate());
  const [endDate, setEndDate] = useState("");
  const [dailyStart, setDailyStart] = useState("09:00");
  const [dailyEnd, setDailyEnd] = useState("21:00");
  const [error, setError] = useState("");
  const [serverErrors, setServerErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    void getBulkDiscountCategories()
      .then((items) => { if (alive) setCategories(items); })
      .catch((reason: Error) => { if (alive) setError(reason.message || "Không tải được danh mục."); })
      .finally(() => { if (alive) setCategoriesLoading(false); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    let alive = true;
    if (!expandedCategory) {
      setResults(null);
      setLoading(false);
      return () => { alive = false; };
    }
    setResults(null);
    setLoading(true);
    const timer = window.setTimeout(() => {
      void searchBulkDiscountProducts({ categoryId: expandedCategory, q: query, page, limit: 12 })
        .then((data) => { if (alive) setResults(data); })
        .catch((reason: Error) => { if (alive) setError(reason.message || "Không tải được sản phẩm."); })
        .finally(() => { if (alive) setLoading(false); });
    }, 400);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [query, page, expandedCategory]);

  const selectedItems = useMemo(() => [...selected.values()], [selected]);
  const selectedProductCount = new Set(selectedItems.map((variant) => variant.product.id)).size;
  const startAt = startDate ? vnBoundaryIso(startDate) : "";
  const endAt = endDate ? vnBoundaryIso(endDate, true) : "";
  const amount = Number(value);
  const previewErrors = useMemo(() => {
    const issues: Array<{ id: string; message: string }> = [];
    for (const variant of selectedItems) {
      const price = Number(variant.price);
      if (type === "FIXED" && amount >= price) issues.push({ id: variant.id, message: `Mức giảm phải thấp hơn giá gốc ${vnd(price)}.` });
      if (startAt && endAt && variant.discounts.some((discount) => inPeriod(discount, startAt, endAt))) {
        issues.push({ id: variant.id, message: "Đã có chương trình giảm giá trùng thời gian." });
      }
    }
    return issues;
  }, [selectedItems, type, amount, startAt, endAt]);

  const toggleVariant = (product: BulkDiscountProduct, variant: BulkDiscountVariant) => {
    if (!isEligible(variant)) return;
    setSelected((current) => {
      const next = new Map(current);
      if (next.has(variant.id)) next.delete(variant.id);
      else next.set(variant.id, { ...variant, product: { id: product.id, name: product.name, categoryIds: product.categoryIds } });
      return next;
    });
    setServerErrors([]);
  };
  const toggleProduct = (product: BulkDiscountProduct) => {
    const eligible = product.variants.filter(isEligible);
    const allSelected = eligible.length > 0 && eligible.every((variant) => selected.has(variant.id));
    setSelected((current) => {
      const next = new Map(current);
      for (const variant of eligible) {
        if (allSelected) next.delete(variant.id);
        else next.set(variant.id, { ...variant, product: { id: product.id, name: product.name, categoryIds: product.categoryIds } });
      }
      return next;
    });
    setServerErrors([]);
  };
  const removeVariant = (id: string) => setSelected((current) => { const next = new Map(current); next.delete(id); return next; });

  const validateForm = () => {
    if (name.trim().length < 2) return "Nhập tên đợt giảm giá để dễ quản lý.";
    if (selectedItems.length === 0) return "Chọn ít nhất một phiên bản sản phẩm.";
    if (selectedItems.length > 500) return "Mỗi đợt tối đa 500 phiên bản. Hãy bỏ chọn bớt trước khi tiếp tục.";
    if (!Number.isSafeInteger(amount) || (type === "PERCENTAGE" ? amount < 1 || amount > 99 : amount < 1_000 || amount % 1_000 !== 0)) return type === "PERCENTAGE" ? "Phần trăm giảm phải là số nguyên từ 1% đến 99%." : "Mức giảm phải là bội số 1.000 ₫.";
    if (!startDate || !endDate || endDate < startDate) return "Ngày kết thúc phải từ ngày bắt đầu trở đi.";
    if (scheduleType === "DAILY_WINDOW" && minuteOfDay(dailyStart) >= minuteOfDay(dailyEnd)) return "Giờ kết thúc phải sau giờ bắt đầu trong ngày.";
    if (previewErrors.length > 0) return "Có phiên bản chưa hợp lệ. Hãy bỏ chọn hoặc điều chỉnh trước khi lưu.";
    return "";
  };
  const nextStep = () => {
    if (selectedItems.length === 0) { setError("Chọn ít nhất một phiên bản sản phẩm."); return; }
    if (selectedItems.length > 500) { setError("Mỗi đợt tối đa 500 phiên bản. Hãy bỏ chọn bớt trước khi tiếp tục."); return; }
    setError("");
    setStep(2);
  };
  const submit = async () => {
    const issue = validateForm();
    if (issue) { setError(issue); return; }
    setSaving(true); setError(""); setServerErrors([]);
    try {
      await createProductDiscountCampaign({
        name: name.trim(), variantIds: selectedItems.map((variant) => variant.id),
        discountType: type, discountValue: amount, scheduleType, startAt, endAt,
        dailyStartMinute: scheduleType === "DAILY_WINDOW" ? minuteOfDay(dailyStart) : null,
        dailyEndMinute: scheduleType === "DAILY_WINDOW" ? minuteOfDay(dailyEnd) : null,
        status: "ACTIVE",
      });
      onSaved(name.trim());
    } catch (reason) {
      if (reason instanceof ApiError && reason.details.length) setServerErrors(reason.details.map((detail) => detail.message));
      else setError(reason instanceof Error ? reason.message : "Không tạo được đợt giảm giá.");
    } finally { setSaving(false); }
  };

  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3">
    <section role="dialog" aria-modal="true" aria-labelledby="bulk-discount-title" className="flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-[4px] bg-white shadow-2xl">
      <header className="flex shrink-0 items-start justify-between border-b border-slate-200 px-5 py-4">
        <div><h2 id="bulk-discount-title" className="text-lg font-bold text-slate-900">Tạo giảm giá hàng loạt</h2><p className="mt-1 text-sm text-slate-500">{step === 1 ? "Chọn sản phẩm và các phiên bản áp dụng." : "Thiết lập một mức giảm chung và kiểm tra giá trước khi lưu."}</p></div>
        <button type="button" aria-label="Đóng" disabled={saving} onClick={() => confirmAdminModalClose(onClose)} className="grid h-9 w-9 cursor-pointer place-items-center rounded-[2px] text-slate-500 hover:bg-slate-100"><X className="h-4 w-4"/></button>
      </header>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-5">
        <div className="mb-4 flex items-center gap-3 text-sm"><span className={`font-semibold ${step === 1 ? "text-vnx-primary" : "text-emerald-700"}`}>1 · Chọn phiên bản</span><span className="h-px w-10 bg-slate-300"/><span className={`font-semibold ${step === 2 ? "text-vnx-primary" : "text-slate-400"}`}>2 · Mức giảm và xem trước</span><span className="ml-auto text-right text-slate-600">{selectedProductCount} sản phẩm · {selectedItems.length} phiên bản <span className="block text-xs">Tối đa 500 phiên bản mỗi đợt</span></span></div>

        {step === 1 ? <>
          <label className="mb-3 block text-sm font-semibold text-slate-700">Tìm sản phẩm hoặc SKU<input disabled={!expandedCategory || categoriesLoading} value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder={expandedCategory ? "Nhập tên sản phẩm hoặc SKU trong danh mục…" : "Mở danh mục để tìm sản phẩm hoặc SKU"} className="mt-1 h-11 w-full rounded-[2px] border border-slate-300 px-3 font-normal outline-none focus:border-vnx-primary disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400" /></label>
          <div className="min-h-[300px] overflow-hidden rounded-[2px] border border-slate-200">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 bg-slate-50 px-4 py-2 text-xs font-bold uppercase tracking-wide text-slate-500"><span>Sản phẩm / phiên bản</span><span>Giá gốc</span></div>
            <div className="max-h-[48vh] overflow-y-auto divide-y divide-slate-100">
              {categoriesLoading ? <p className="px-4 py-12 text-center text-sm text-slate-500">Đang tải danh mục…</p> : categories.length ? categories.map((category) => {
                const expandedNow = expandedCategory === category.id;
                const selectedInCategory = new Set(selectedItems.filter((variant) => variant.product.categoryIds.includes(category.id)).map((variant) => variant.product.id)).size;
                return <section key={category.id} className="border-b border-slate-100 last:border-0">
                  <button type="button" aria-expanded={expandedNow} aria-controls={`bulk-category-${category.id}`} onClick={() => { setExpandedCategory(expandedNow ? null : category.id); setExpandedProduct(null); setPage(1); }} className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50">
                    <span className="min-w-0"><span className="block truncate text-sm font-semibold text-slate-900">{category.name}</span><span className="mt-0.5 block text-xs text-slate-500">{selectedInCategory ? `Đã chọn ${selectedInCategory} sản phẩm` : "Chưa chọn sản phẩm"}</span></span>
                    <ChevronDown size={16} className={`shrink-0 text-slate-500 transition-transform ${expandedNow ? "rotate-180" : ""}`}/>
                  </button>
                  {expandedNow && <div id={`bulk-category-${category.id}`} className="border-t border-slate-100 bg-slate-50/60">
                    {loading ? <p className="px-4 py-8 text-center text-sm text-slate-500">Đang tìm sản phẩm…</p> : results?.items.length ? results.items.map((product) => {
                const eligible = product.variants.filter(isEligible);
                const allSelected = eligible.length > 0 && eligible.every((variant) => selected.has(variant.id));
                const someSelected = eligible.some((variant) => selected.has(variant.id));
                const productExpanded = expandedProduct === product.id;
                return <div key={product.id}>
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 hover:bg-slate-50">
                    <label className="flex min-w-0 cursor-pointer items-start gap-3"><input aria-label={`Chọn tất cả phiên bản của ${product.name}`} type="checkbox" checked={allSelected} ref={(node) => { if (node) node.indeterminate = someSelected && !allSelected; }} disabled={!eligible.length} onChange={() => toggleProduct(product)} className="mt-1 h-4 w-4 accent-vnx-primary"/><span className="min-w-0"><span className="block truncate text-sm font-semibold text-slate-900">{product.name}</span><span className="mt-0.5 block text-xs text-slate-500">{eligible.length} phiên bản đủ điều kiện{product.variants.length > eligible.length ? ` · ${product.variants.length - eligible.length} phiên bản loại trừ` : ""}</span></span></label>
                    <button type="button" onClick={() => setExpandedProduct(productExpanded ? null : product.id)} className="cursor-pointer px-2 py-1 text-xs font-semibold text-vnx-primary">{productExpanded ? "Thu gọn" : "Chọn phiên bản"}</button>
                  </div>
                  {productExpanded && <div className="border-t border-slate-100 bg-slate-50/70">
                    {product.variants.map((variant) => {
                      const available = isEligible(variant);
                      const selectedNow = selected.has(variant.id);
                      const reason = variant.status !== "ACTIVE" ? "Phiên bản đã ngừng hoạt động" : variant.pricingMode !== "FIXED" ? "Sản phẩm liên hệ" : !(Number(variant.price) > 0) ? "Chưa có giá bán" : "";
                      return <label key={variant.id} className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-slate-100 px-4 py-2.5 last:border-0 ${available ? "cursor-pointer" : "cursor-not-allowed opacity-60"}`}><span className="flex min-w-0 items-center gap-3"><input type="checkbox" aria-label={`Chọn ${product.name}, ${versionLabel(variant)}`} disabled={!available} checked={selectedNow} onChange={() => toggleVariant(product, variant)} className="h-4 w-4 accent-vnx-primary"/><span className="min-w-0"><span className="block truncate text-sm text-slate-800">{versionLabel(variant)}</span><span className="block text-xs text-slate-500">{variant.sku || "Không có SKU"}{reason ? ` · ${reason}` : ""}</span></span></span><span className="text-sm font-medium text-slate-700">{vnd(variant.price == null ? null : Number(variant.price))}</span></label>;
                    })}
                  </div>}
                </div>;
                    }) : <p className="px-4 py-8 text-center text-sm text-slate-500">Không tìm thấy sản phẩm phù hợp trong danh mục này.</p>}
                    {results && <div className="flex items-center justify-between border-t border-slate-200 px-4 py-2 text-xs text-slate-600"><span>{results.total} sản phẩm · Trang {page}/{results.totalPages}</span><div className="flex gap-2"><button type="button" disabled={page <= 1 || loading} onClick={() => setPage((current) => current - 1)} className="h-8 cursor-pointer rounded-[2px] border border-slate-300 px-3 disabled:cursor-not-allowed disabled:opacity-40">Trước</button><button type="button" disabled={page >= results.totalPages || loading} onClick={() => setPage((current) => current + 1)} className="h-8 cursor-pointer rounded-[2px] border border-slate-300 px-3 disabled:cursor-not-allowed disabled:opacity-40">Tiếp</button></div></div>}
                  </div>}
                </section>;
              }) : <p className="px-4 py-12 text-center text-sm text-slate-500">Không có danh mục chứa sản phẩm phù hợp.</p>}
            </div>
          </div>
        </> : <>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-semibold text-slate-700">Tên đợt giảm giá<input value={name} maxLength={120} onChange={(event) => setName(event.target.value)} placeholder="Ví dụ: Sale linh kiện cuối tháng" className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 px-3 font-normal"/></label>
            <div className="grid grid-cols-2 gap-3"><label className="text-sm font-semibold text-slate-700">Kiểu giảm<select value={type} onChange={(event) => setType(event.target.value as typeof type)} className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 bg-white px-3 font-normal"><option value="PERCENTAGE">Phần trăm</option><option value="FIXED">Số tiền</option></select></label><label className="text-sm font-semibold text-slate-700">Mức giảm ({type === "PERCENTAGE" ? "% · 1–99" : "₫ · bước 1.000"})<input value={type === "FIXED" ? (value ? new Intl.NumberFormat("vi-VN").format(Number(value)) : "") : value} onChange={(event) => setValue(type === "FIXED" ? digitsOnly(event.target.value) : event.target.value)} inputMode="numeric" className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 px-3 font-normal"/></label></div>
            <label className="text-sm font-semibold text-slate-700">Ngày bắt đầu<input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 px-2 font-normal"/><span className="mt-1 block text-xs font-normal text-slate-500">00:00, giờ Việt Nam.</span></label>
            <label className="text-sm font-semibold text-slate-700">Ngày kết thúc<input type="date" min={startDate} value={endDate} onChange={(event) => setEndDate(event.target.value)} className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 px-2 font-normal"/><span className="mt-1 block text-xs font-normal text-slate-500">Bao gồm hết ngày đã chọn.</span></label>
          </div>
          <div role="tablist" aria-label="Lịch áp dụng" className="mt-4 flex border-b border-slate-200"><button type="button" role="tab" aria-selected={scheduleType === "DATE_RANGE"} onClick={() => setScheduleType("DATE_RANGE")} className={`h-10 cursor-pointer border-b-2 px-3 text-sm font-semibold ${scheduleType === "DATE_RANGE" ? "border-vnx-primary text-vnx-primary" : "border-transparent text-slate-500"}`}>Theo ngày</button><button type="button" role="tab" aria-selected={scheduleType === "DAILY_WINDOW"} onClick={() => setScheduleType("DAILY_WINDOW")} className={`h-10 cursor-pointer border-b-2 px-3 text-sm font-semibold ${scheduleType === "DAILY_WINDOW" ? "border-vnx-primary text-vnx-primary" : "border-transparent text-slate-500"}`}>Khung giờ mỗi ngày</button></div>
          {scheduleType === "DAILY_WINDOW" && <div className="mt-3 grid gap-3 sm:grid-cols-2"><label className="text-sm font-semibold text-slate-700">Từ<input type="time" value={dailyStart} onChange={(event) => setDailyStart(event.target.value)} className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 px-2 font-normal"/></label><label className="text-sm font-semibold text-slate-700">Đến<input type="time" value={dailyEnd} onChange={(event) => setDailyEnd(event.target.value)} className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 px-2 font-normal"/></label></div>}
          <div className="mt-4 flex min-h-0 flex-1 flex-col overflow-hidden rounded-[2px] border border-slate-200"><div className="flex shrink-0 items-center justify-between bg-slate-50 px-3 py-2 text-sm font-semibold"><span>Xem trước {selectedItems.length} phiên bản</span><span className="text-xs font-normal text-slate-500">Giá chưa gồm VAT</span></div><div className="max-h-[34vh] overflow-auto"><table className="w-full min-w-[720px] text-left text-xs"><thead className="sticky top-0 bg-white text-slate-500"><tr><th className="px-3 py-2">Sản phẩm / phiên bản</th><th className="px-3 py-2 text-right">Giá gốc</th><th className="px-3 py-2 text-right">Mức giảm</th><th className="px-3 py-2 text-right">Giá sau giảm</th><th className="px-3 py-2"/></tr></thead><tbody className="divide-y divide-slate-100">{selectedItems.map((variant) => { const price = Number(variant.price); const discountAmount = type === "PERCENTAGE" ? Math.round(price * amount / 100) : amount; const issue = previewErrors.find((item) => item.id === variant.id); return <tr key={variant.id} className={issue ? "bg-amber-50" : ""}><td className="px-3 py-2"><span className="block font-semibold text-slate-800">{variant.product.name}</span><span className="text-slate-500">{versionLabel(variant)} · {variant.sku || "Không SKU"}</span>{issue && <span className="mt-1 block text-amber-800">{issue.message}</span>}</td><td className="px-3 py-2 text-right">{vnd(price)}</td><td className="px-3 py-2 text-right text-rose-700">{vnd(discountAmount)}</td><td className="px-3 py-2 text-right font-bold">{vnd(price - discountAmount)}</td><td className="px-3 py-2 text-right"><button type="button" onClick={() => removeVariant(variant.id)} aria-label={`Bỏ ${variant.product.name}`} className="cursor-pointer text-slate-400 hover:text-red-600">Bỏ</button></td></tr>; })}</tbody></table></div><div className="shrink-0 border-t border-slate-200 px-3 py-2 text-sm font-semibold">Tổng phiên bản áp dụng: {selectedItems.length}</div></div>
        </>}
        {(error || serverErrors.length > 0) && <div role="alert" className="mt-3 rounded-[2px] border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error && <p>{error}</p>}{serverErrors.map((message, index) => <p key={`${message}-${index}`}>{message}</p>)}</div>}
      </div>
      <footer className="flex shrink-0 items-center justify-between border-t border-slate-200 bg-white px-5 py-3"><button type="button" onClick={() => step === 1 ? confirmAdminModalClose(onClose) : setStep(1)} className="h-10 cursor-pointer rounded-[2px] border border-slate-300 px-4 text-sm font-semibold">{step === 1 ? "Hủy" : "Quay lại chọn sản phẩm"}</button>{step === 1 ? <button type="button" disabled={!selectedItems.length || loading} onClick={nextStep} className="h-10 cursor-pointer rounded-[2px] bg-vnx-primary px-5 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-40">Thiết lập và xem trước</button> : <button type="button" disabled={saving || previewErrors.length > 0 || !selectedItems.length} onClick={() => void submit()} className="h-10 cursor-pointer rounded-[2px] bg-vnx-primary px-5 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-40">{saving ? "Đang lưu…" : `Tạo đợt · ${selectedItems.length} phiên bản`}</button>}</footer>
    </section>
  </div>;
}
