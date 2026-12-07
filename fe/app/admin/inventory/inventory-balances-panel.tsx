"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Boxes, ChevronLeft, ChevronRight, PackageCheck, PackageX, RefreshCw, Search, TrendingDown } from "lucide-react";
import { getInventoryBalances, type InventoryBalanceResponse } from "@/lib/api/admin-inventory";
import { AdminAnimatedCount } from "../components/admin-animated-count";
import { AdminTableLoadingRows } from "@/components/shared/route-skeletons";

const number = new Intl.NumberFormat("vi-VN");

export function InventoryBalancesPanel({ initialFilter = "", initialQuery = "", refreshToken = 0 }: { initialFilter?: string; initialQuery?: string; refreshToken?: number }) {
  const [data, setData] = useState<InventoryBalanceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [q, setQ] = useState(initialQuery);
  const [filter, setFilter] = useState(initialFilter);

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { setData(await getInventoryBalances({ page, q, filter })); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Không tải được tồn kho hiện tại."); }
    finally { setLoading(false); }
  }, [page, q, filter]);
  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load, refreshToken]);
  function setStockView(next: string) {
    setFilter(next); setPage(1);
    const params = new URLSearchParams(window.location.search);
    if (next) params.set("filter", next); else params.delete("filter");
    const query = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
  }

  return <div className="flex min-h-0 flex-1 flex-col gap-3">
    <div className="grid shrink-0 grid-cols-2 gap-2.5 xl:grid-cols-4">
      {[
        { label: "Phiên bản quản lý tồn", value: data?.meta.summary.variants, icon: Boxes, tone: "bg-blue-100 text-blue-700", cardTone: "border-blue-200 bg-blue-50", valueTone: "text-blue-900" },
        { label: "Có thể bán", value: data?.meta.summary.availableUnits, icon: PackageCheck, tone: "bg-emerald-100 text-emerald-700", cardTone: "border-emerald-200 bg-emerald-50", valueTone: "text-emerald-900" },
        { label: "Sắp hết hàng", value: data?.meta.summary.lowStock, icon: TrendingDown, tone: "bg-amber-100 text-amber-800", cardTone: "border-amber-200 bg-amber-50", valueTone: "text-amber-900" },
        { label: "Hết hàng", value: data?.meta.summary.outOfStock, icon: PackageX, tone: "bg-rose-100 text-rose-700", cardTone: "border-rose-200 bg-rose-50", valueTone: "text-rose-900" },
      ].map((card) => <article key={card.label} className={`admin-metric-card flex min-w-0 items-center gap-3 rounded-[2px] border px-3.5 py-3 ${card.cardTone}`}>
        <span className={`admin-accent-tile grid h-9 w-9 shrink-0 place-items-center rounded-[2px] ${card.tone}`}><card.icon className="h-4 w-4"/></span>
        <div className="min-w-0"><p className="truncate text-xs font-medium text-slate-600">{card.label}</p><p className={`admin-metric-value mt-0.5 text-lg font-bold tabular-nums ${card.valueTone}`}>{card.value == null ? "-" : <AdminAnimatedCount value={card.value} />}</p></div>
      </article>)}
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <label className="relative min-w-[220px] flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"/><input value={q} onChange={(event) => { setQ(event.target.value); setPage(1); }} placeholder="Tìm theo sản phẩm hoặc SKU" className="h-10 w-full rounded-[2px] border border-slate-300 bg-white pl-9 pr-3 text-sm"/></label>
      <div className="flex h-10 items-center gap-1 rounded-[2px] border border-slate-200 bg-slate-50 p-1" aria-label="Lọc tình trạng tồn kho">
        {[{ value: "", label: "Tất cả" }, { value: "out", label: "Hết hàng" }, { value: "low", label: "Cần bổ sung" }].map((option) => <button key={option.value || "all"} type="button" onClick={() => setStockView(option.value)} aria-pressed={filter === option.value} className={`h-8 cursor-pointer rounded-[2px] px-2.5 text-xs font-semibold transition-colors ${filter === option.value ? option.value === "out" ? "bg-rose-100 text-rose-800" : option.value === "low" ? "bg-amber-100 text-amber-900" : "bg-white text-slate-800 shadow-sm" : "text-slate-600 hover:bg-white"}`}>{option.value === "out" || option.value === "low" ? <AlertTriangle className="mr-1 inline h-3.5 w-3.5"/> : null}{option.label}</button>)}
      </div>
      <button type="button" onClick={() => void load()} disabled={loading} title="Làm mới" aria-label="Làm mới tồn kho" className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-[2px] border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}/></button>
    </div>
    <p className="text-xs text-slate-500">Có thể bán = tồn thực tế − đang giữ. Hàng “Order on request” đã nhập cũng được liệt kê nhưng không tính vào lượng bán chung hoặc các chỉ số tồn kho.</p>
    {error && <p role="alert" className="rounded-[2px] bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    <div className="min-h-0 flex-1 overflow-auto rounded-[2px] border border-slate-200 bg-white">
      <table className="w-full min-w-[980px] border-collapse text-left text-sm"><thead className="sticky top-0 z-[1] bg-slate-50 text-xs uppercase text-slate-500"><tr>{["Sản phẩm / SKU", "Tồn thực tế", "Đang giữ", "Có thể bán", "Phân bổ theo kho", "Thao tác"].map((heading) => <th key={heading} className="border-b px-3 py-3">{heading}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">
        {loading && <AdminTableLoadingRows columns={6} rows={5} />}
        {!loading && data?.data.map((row) => { const orderOnRequest = row.inventoryMode === "ORDER_ON_REQUEST"; const status = row.available <= 0 ? "out" : row.available <= (data.meta.lowStockThreshold ?? 5) ? "low" : "ok"; return <tr key={row.variantId} className="align-middle hover:bg-slate-50"><td className="px-3 py-3"><div className="flex flex-wrap items-center gap-1.5 font-semibold text-slate-800">{row.productName}{orderOnRequest ? <span className="rounded-[2px] bg-sky-50 px-1.5 py-0.5 text-xs font-bold text-sky-800 ring-1 ring-inset ring-sky-200">Order on request</span> : null}</div><div className="mt-0.5 text-xs text-slate-500">SKU: {row.sku || "Chưa có SKU"}</div></td><td className="px-3 py-3 font-medium tabular-nums text-slate-700">{number.format(row.quantity)}</td><td className="px-3 py-3 tabular-nums"><span className={row.reservedQuantity > 0 ? "font-semibold text-violet-700" : "text-slate-500"}>{number.format(row.reservedQuantity)}</span></td><td className="px-3 py-3"><div className="flex flex-col items-start gap-1">{orderOnRequest ? <><strong className="rounded-[2px] bg-sky-50 px-2 py-1 text-sm text-sky-800">Không bán chung</strong><span className="text-xs font-medium text-slate-600">Ngoài đơn: {number.format(row.available)}</span></> : <><strong className={`rounded-[2px] px-2 py-1 text-sm tabular-nums ${status === "out" ? "bg-rose-50 text-rose-800" : status === "low" ? "bg-amber-50 text-amber-900" : "bg-emerald-50 text-emerald-800"}`}>{number.format(row.available)}</strong><span className={`text-xs font-semibold ${status === "out" ? "text-rose-700" : status === "low" ? "text-amber-800" : "text-emerald-700"}`}>{status === "out" ? "Hết hàng" : status === "low" ? "Cần bổ sung" : "Đủ hàng"}</span></>}</div></td><td className="max-w-[260px] px-3 py-3"><div className="flex flex-wrap gap-1.5">{row.warehouseSummary ? row.warehouseSummary.split(", ").map((entry, index) => <span key={`${row.variantId}-${index}`} className="rounded-[2px] border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700">{entry}</span>) : <span className="text-xs text-slate-400">Chưa phân bổ kho</span>}</div></td><td className="px-3 py-3"><div className="flex flex-wrap gap-x-3 gap-y-1 text-xs"><a href={`/admin/inventory?view=history&q=${encodeURIComponent(row.sku || row.productName)}`} className="whitespace-nowrap font-semibold text-vnx-primary hover:underline">Xem lịch sử</a>{!orderOnRequest ? <a href={`/admin/inventory?variantQuery=${encodeURIComponent(row.sku || row.productName)}&adjust=1`} className="whitespace-nowrap font-semibold text-slate-700 hover:text-vnx-primary hover:underline">Nhập / điều chỉnh</a> : null}</div></td></tr>; })}
        {!loading && !data?.data.length && <tr><td colSpan={6} className="p-10 text-center text-slate-500">Không có sản phẩm phù hợp với bộ lọc.</td></tr>}
      </tbody></table>
    </div>
    <footer className="flex items-center justify-between text-sm text-slate-600"><span>{data?.meta.total ?? 0} phiên bản hiển thị</span><div className="flex items-center gap-2"><button type="button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)} aria-label="Trang trước" className="cursor-pointer rounded-[2px] border p-2 disabled:cursor-not-allowed disabled:opacity-40"><ChevronLeft className="h-4 w-4"/></button><span>Trang {data?.meta.page ?? page} / {Math.max(1, data?.meta.totalPages ?? 1)}</span><button type="button" disabled={page >= (data?.meta.totalPages ?? 1)} onClick={() => setPage((value) => value + 1)} aria-label="Trang sau" className="cursor-pointer rounded-[2px] border p-2 disabled:cursor-not-allowed disabled:opacity-40"><ChevronRight className="h-4 w-4"/></button></div></footer>
  </div>;
}
