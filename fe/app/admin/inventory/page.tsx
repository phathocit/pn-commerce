"use client";

import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowDownToLine, ArrowUpFromLine, Boxes, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, History, LoaderCircle, Plus, RefreshCw, Search } from "lucide-react";
import { createStockMovement, getInventoryOptions, getStockMovements, type InventoryOption, type StockMovement, type StockMovementResponse } from "@/lib/api/admin-inventory";
import { InventoryBalancesPanel } from "./inventory-balances-panel";
import { AdminTableLoadingRows } from "@/components/shared/route-skeletons";

const labels: Record<string, string> = { IMPORT: "Nhập kho", SALE: "Xuất bán", RETURN: "Hàng hoàn", ADJUSTMENT: "Điều chỉnh", RESERVE: "Giữ cho đơn", RELEASE: "Nhả giữ kho", CANCEL: "Hủy giữ kho" };
const movementTone: Record<string, string> = {
  IMPORT: "bg-emerald-50 text-emerald-800",
  RETURN: "bg-teal-50 text-teal-800",
  SALE: "bg-blue-50 text-blue-800",
  ADJUSTMENT: "bg-amber-50 text-amber-800",
  RESERVE: "bg-violet-50 text-violet-800",
  RELEASE: "bg-cyan-50 text-cyan-800",
  CANCEL: "bg-slate-100 text-slate-700",
};
const number = new Intl.NumberFormat("vi-VN");

function movementSummary(movement: StockMovement) {
  if (movement.type === "RESERVE") return `Giữ ${number.format(movement.quantity)} cho đơn`;
  if (movement.type === "RELEASE") return `Nhả giữ ${number.format(movement.quantity)}`;
  if (movement.type === "CANCEL") return `Hủy giữ ${number.format(movement.quantity)}`;
  if (movement.type === "IMPORT") return `+${number.format(movement.quantity)} nhập kho`;
  if (movement.type === "RETURN") return `+${number.format(movement.quantity)} hàng hoàn`;
  if (movement.type === "SALE") return `−${number.format(movement.quantity)} xuất bán`;
  if (movement.type === "ADJUSTMENT" && movement.quantityBefore != null && movement.quantityAfter != null) {
    const delta = movement.quantityAfter - movement.quantityBefore;
    return `${delta > 0 ? "+" : delta < 0 ? "−" : "±"}${number.format(Math.abs(delta))} điều chỉnh`;
  }
  return `Điều chỉnh ${number.format(movement.quantity)}`;
}

function transition(before: number | null, after: number | null) {
  return before == null || after == null ? "Chưa có dữ liệu" : `${number.format(before)} → ${number.format(after)}`;
}

export default function AdminInventoryPage() {
  const searchParams = useSearchParams();
  const initialFilter = searchParams.get("filter");
  const [data, setData] = useState<StockMovementResponse | null>(null);
  const [options, setOptions] = useState<InventoryOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [adjustmentFormOpen, setAdjustmentFormOpen] = useState(() => Boolean(searchParams.get("variantQuery") || searchParams.get("adjust") === "1"));
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [page, setPage] = useState(1);
  const [q, setQ] = useState(() => searchParams.get("q") || "");
  const [variantQuery, setVariantQuery] = useState(() => searchParams.get("variantQuery") || "");
  const [filter, setFilter] = useState("");
  const [view, setView] = useState<"stock" | "history">(() => searchParams.get("view") === "history" ? "history" : "stock");
  const [stockRefresh, setStockRefresh] = useState(0);
  const [stockFilter, setStockFilter] = useState(() => initialFilter === "low" || initialFilter === "out" ? initialFilter : "");
  const [variantId, setVariantId] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [type, setType] = useState("IMPORT");
  const [direction, setDirection] = useState<"IN" | "OUT">("IN");
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState("");
  function changeView(next: "stock" | "history") {
    setView(next);
    const params = new URLSearchParams(window.location.search);
    if (next === "stock") params.delete("view"); else params.set("view", "history");
    if (next === "history") params.delete("filter");
    const filterParam = params.get("filter");
    setStockFilter(filterParam === "low" || filterParam === "out" ? filterParam : "");
    const query = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
  }
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { const movements = await getStockMovements({ page, q, type: filter }); setData(movements); }
    catch (e) { setError(e instanceof Error ? e.message : "Không tải được lịch sử kho."); }
    finally { setLoading(false); }
  }, [page, q, filter]);
  useEffect(() => {
    if (view !== "history") return;
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load, view]);
  useEffect(() => {
    if (view !== "stock" || !adjustmentFormOpen) return;
    const timer = window.setTimeout(() => { void getInventoryOptions(variantQuery).then(setOptions).catch((e: Error) => setError(e.message)); }, 250);
    return () => window.clearTimeout(timer);
  }, [variantQuery, view, adjustmentFormOpen]);
  const selected = options.find((v) => v.variantId === variantId && v.warehouseId === warehouseId);
  const movementDirection = type === "ADJUSTMENT" ? direction : type === "SALE" ? "OUT" : "IN";
  const stockDelta = movementDirection === "IN" ? quantity : -quantity;
  const projectedQuantity = selected && Number.isSafeInteger(quantity) ? selected.quantity + stockDelta : null;
  const projectedAvailable = projectedQuantity == null || !selected ? null : projectedQuantity - selected.reservedQuantity;
  const wouldReduceReservedStock = projectedQuantity != null && selected != null && projectedQuantity < selected.reservedQuantity;
  async function submit(event: React.FormEvent) {
    event.preventDefault(); if (saving) return;
    setSaving(true); setError(""); setSuccess("");
    try { await createStockMovement({ variantId, warehouseId, type, quantity, ...(type === "ADJUSTMENT" ? { direction } : {}), note }); setSuccess("Đã cập nhật tồn kho và lưu vào lịch sử."); setNote(""); if (view === "history") await load(); else setStockRefresh((value) => value + 1); }
    catch (e) { setError(e instanceof Error ? e.message : "Không thể cập nhật tồn kho."); }
    finally { setSaving(false); }
  }
  return <section className="flex h-full min-h-0 w-full min-w-0 flex-col gap-4 overflow-hidden">
    <header className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="flex items-center gap-2 text-2xl font-bold"><Boxes className="h-6 w-6 text-vnx-primary"/>{view === "stock" ? "Tồn kho" : "Lịch sử kho"}</h1><p className="mt-1 text-sm text-slate-500">{view === "stock" ? "Theo dõi số lượng thực tế, hàng đang giữ và tồn có thể bán." : "Tra cứu các lần nhập, xuất, giữ, hoàn và điều chỉnh tồn kho."}</p></div>{view === "history" ? <button type="button" onClick={() => void load()} className="inline-flex cursor-pointer items-center gap-2 rounded-[2px] border border-slate-300 bg-white px-3 py-2 text-sm font-semibold hover:bg-slate-50"><RefreshCw className="h-4 w-4"/>Làm mới</button> : <button type="button" onClick={() => setAdjustmentFormOpen((open) => !open)} aria-expanded={adjustmentFormOpen} className="inline-flex cursor-pointer items-center gap-2 rounded-[2px] bg-vnx-primary px-3 py-2 text-sm font-semibold text-white hover:bg-vnx-primary-hover"><Plus className="h-4 w-4"/>{adjustmentFormOpen ? "Thu gọn biểu mẫu" : "Nhập / điều chỉnh tồn"}</button>}</header>
    <nav aria-label="Chế độ kho hàng" className="flex shrink-0 gap-1 border-b border-slate-200"><button type="button" onClick={() => changeView("stock")} aria-current={view === "stock" ? "page" : undefined} className={`inline-flex cursor-pointer items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-semibold ${view === "stock" ? "border-vnx-primary text-vnx-primary" : "border-transparent text-slate-500 hover:text-slate-800"}`}><Boxes className="h-4 w-4"/>Tồn kho hiện tại</button><button type="button" onClick={() => changeView("history")} aria-current={view === "history" ? "page" : undefined} className={`inline-flex cursor-pointer items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-semibold ${view === "history" ? "border-vnx-primary text-vnx-primary" : "border-transparent text-slate-500 hover:text-slate-800"}`}><History className="h-4 w-4"/>Lịch sử biến động</button></nav>
    {error && <p role="alert" className="rounded-[2px] bg-red-50 p-3 text-sm text-red-700">{error}</p>}{success && <p role="status" className="rounded-[2px] bg-emerald-50 p-3 text-sm text-emerald-700">{success}</p>}
    {view === "stock" && (
    <div className={`shrink-0 overflow-hidden rounded-[2px] border bg-white ${adjustmentFormOpen ? "border-slate-200" : "border-blue-200"}`}>
    <button type="button" aria-expanded={adjustmentFormOpen} aria-controls="inventory-adjustment-form" onClick={() => setAdjustmentFormOpen((open) => !open)} className={`flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left transition-colors ${adjustmentFormOpen ? "hover:bg-slate-50" : "bg-blue-50/70 hover:bg-[#edf7dc]"}`}><span className="flex min-w-0 items-center gap-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[2px] bg-blue-100 text-vnx-primary"><Plus className="h-4 w-4"/></span><span><span className="block text-sm font-semibold text-slate-900">Cập nhật tồn kho</span><span className="mt-0.5 block text-xs text-slate-600">Ghi nhận nhập hàng, hàng hoàn hoặc điều chỉnh kiểm kê.</span></span></span><span className="inline-flex shrink-0 items-center gap-1.5 rounded-[2px] bg-vnx-primary px-3 py-2 text-xs font-semibold text-white">{adjustmentFormOpen ? "Thu gọn" : "Mở biểu mẫu"}{adjustmentFormOpen ? <ChevronUp className="h-3.5 w-3.5"/> : <ChevronDown className="h-3.5 w-3.5"/>}</span></button>
    {adjustmentFormOpen && <form id="inventory-adjustment-form" onSubmit={submit} className="grid shrink-0 grid-cols-1 gap-4 border-t border-slate-200 p-4 lg:grid-cols-2">
      <section className="min-w-0 space-y-1"><h2 className="text-xs font-semibold leading-4 text-slate-700">Sản phẩm và kho</h2><div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"/><input value={variantQuery} onChange={(e) => { setVariantQuery(e.target.value); setVariantId(""); setWarehouseId(""); }} placeholder="Tìm theo tên sản phẩm hoặc SKU" className="h-10 w-full rounded-[2px] border border-slate-300 bg-white pl-9 pr-3 text-sm outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]"/></div><select required aria-label="Chọn phiên bản và kho" value={`${variantId}|${warehouseId}`} onChange={(e) => { const [v, w] = e.target.value.split("|"); setVariantId(v); setWarehouseId(w); }} className="h-10 w-full rounded-[2px] border border-slate-300 bg-white px-3 text-sm outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]"><option value="|">Chọn sản phẩm, phiên bản và kho</option>{options.map((o) => <option key={`${o.variantId}-${o.warehouseId}`} value={`${o.variantId}|${o.warehouseId}`}>{o.productName} · {o.sku || "Không có SKU"} · {o.warehouseName} (tồn {o.quantity}, giữ {o.reservedQuantity})</option>)}</select>{selected ? <p className="min-h-4 text-xs leading-4 text-slate-500">Đang chọn <strong className="text-slate-700">{selected.productName}</strong> · {selected.warehouseName}</p> : <p className="min-h-4" aria-hidden="true"/>}</section>
      <div className="flex h-full min-w-0 flex-col"><div className="mb-1 flex h-4 items-center justify-between gap-2"><h2 className="text-xs font-semibold leading-4 text-slate-700">Xem trước tồn kho</h2><span className={`inline-flex items-center gap-1 text-xs font-semibold ${movementDirection === "IN" ? "text-emerald-700" : "text-amber-700"}`}>{movementDirection === "IN" ? <ArrowDownToLine className="h-3.5 w-3.5"/> : <ArrowUpFromLine className="h-3.5 w-3.5"/>}{movementDirection === "IN" ? "Tăng tồn" : "Giảm tồn"}</span></div><section className={`flex-1 rounded-[2px] border p-1.5 ${wouldReduceReservedStock ? "border-rose-200 bg-rose-50" : "border-slate-200 bg-slate-50"}`}>{selected ? <><div className="mt-2 grid grid-cols-3 items-center gap-2 text-center"><div><p className="text-xs text-slate-500">Trước</p><p className="mt-1 text-lg font-bold tabular-nums text-slate-800">{number.format(selected.quantity)}</p></div><div><p className="text-xs text-slate-500">Thay đổi</p><p className={`mt-1 text-sm font-bold tabular-nums ${movementDirection === "IN" ? "text-emerald-700" : "text-amber-700"}`}>{movementDirection === "IN" ? "+" : "−"}{number.format(quantity)}</p></div><div><p className="text-xs text-slate-500">Sau</p><p className="mt-1 text-lg font-bold tabular-nums text-slate-900">{projectedQuantity == null ? "—" : number.format(projectedQuantity)}</p></div></div><div className="mt-2 flex flex-wrap justify-between gap-2 border-t border-slate-200 pt-2 text-xs text-slate-600"><span>Đang giữ: <strong>{number.format(selected.reservedQuantity)}</strong></span><span>Khả dụng sau: <strong>{projectedAvailable == null ? "—" : number.format(projectedAvailable)}</strong></span></div></> : <p className="mt-2 rounded-[2px] border border-dashed border-slate-300 bg-white px-3 py-2 text-center text-xs text-slate-500">Chọn sản phẩm và kho để xem tồn trước/sau.</p>}{wouldReduceReservedStock ? <p role="alert" className="mt-2 text-xs font-semibold text-rose-700">Tồn sau cập nhật thấp hơn số lượng đang giữ cho đơn.</p> : null}</section></div>
      <section className="min-w-0 self-start"><div className="grid grid-cols-3 items-start gap-3"><label className="block min-w-0 text-xs font-semibold leading-4 text-slate-600">Nghiệp vụ<select value={type} onChange={(e) => setType(e.target.value)} className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 bg-white px-2 text-sm font-normal outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]"><option value="IMPORT">Nhập hàng · tăng tồn</option><option value="RETURN">Nhận hàng hoàn · tăng tồn</option><option value="ADJUSTMENT">Điều chỉnh kiểm kê</option><option value="SALE">Xuất thủ công · giảm tồn</option></select></label><label className="block min-w-0 text-xs font-semibold leading-4 text-slate-600">Tăng / giảm<select disabled={type !== "ADJUSTMENT"} value={type === "ADJUSTMENT" ? direction : movementDirection} onChange={(e) => setDirection(e.target.value as "IN" | "OUT")} className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 bg-white px-2 text-sm font-normal outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce] disabled:bg-slate-50 disabled:text-slate-500"><option value="IN">Tăng tồn</option><option value="OUT">Giảm tồn</option></select></label><label className="block min-w-0 text-xs font-semibold leading-4 text-slate-600">Số lượng<input type="number" min={1} step={1} required value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 bg-white px-2 text-sm font-normal outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]"/></label></div></section>
      <label className="block min-w-0 text-xs font-semibold leading-4 text-slate-600">Lý do cập nhật<textarea required minLength={3} maxLength={500} rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ví dụ: Nhập hàng theo phiếu 023 hoặc điều chỉnh sau kiểm kê…" className="mt-1 h-[88px] w-full resize-y rounded-[2px] border border-slate-300 px-3 py-2.5 text-sm font-normal outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]"/></label>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 lg:col-span-2"><p className="text-xs text-slate-500">Thay đổi sẽ lưu người thực hiện, thời điểm và lý do.</p><button disabled={saving || !variantId || !Number.isSafeInteger(quantity) || quantity < 1 || note.trim().length < 3 || wouldReduceReservedStock} className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-[2px] bg-vnx-primary px-4 text-sm font-bold text-white hover:bg-vnx-primary-hover disabled:cursor-not-allowed disabled:opacity-50">{saving ? <LoaderCircle className="h-4 w-4 animate-spin"/> : <Plus className="h-4 w-4"/>}Lưu cập nhật</button></div>
    </form>}
    </div>
    )}
    {view === "stock" ? <InventoryBalancesPanel initialFilter={stockFilter} initialQuery={searchParams.get("sku") || ""} refreshToken={stockRefresh}/> : <>
    <div className="flex flex-wrap items-center gap-2"><label className="relative min-w-[230px] flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"/><input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Tìm sản phẩm, SKU hoặc lý do" className="h-10 w-full rounded-[2px] border border-slate-300 bg-white pl-9 pr-3 text-sm"/></label><select value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1); }} className="h-10 rounded-[2px] border border-slate-300 bg-white px-3 text-sm"><option value="">Tất cả nghiệp vụ</option>{Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
    <div className="min-h-0 flex-1 overflow-auto rounded-[2px] border border-slate-200 bg-white">
      <div className="border-b border-slate-100 bg-slate-50/70 px-4 py-2.5 text-xs text-slate-600">
        <strong className="text-slate-800">Cách đọc:</strong> Tồn thực tế là số hàng trong kho; đang giữ là hàng dành cho đơn; có thể bán = tồn thực tế − đang giữ.
      </div>
      <table className="w-full min-w-[980px] border-collapse text-left text-sm">
        <thead className="sticky top-0 z-[1] bg-white text-xs uppercase tracking-wide text-slate-500 shadow-[0_1px_0_0_#e2e8f0]">
          <tr><th className="px-4 py-3">Thời điểm</th><th className="px-4 py-3">Biến động / sản phẩm</th><th className="px-4 py-3">Ảnh hưởng tồn kho</th><th className="px-4 py-3">Đơn liên quan / ghi chú</th></tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {loading && <AdminTableLoadingRows columns={4} rows={5} />}
          {data?.data.map((m: StockMovement) => {
            const availableBefore = m.quantityBefore == null || m.reservedBefore == null ? null : m.quantityBefore - m.reservedBefore;
            const availableAfter = m.quantityAfter == null || m.reservedAfter == null ? null : m.quantityAfter - m.reservedAfter;
            return <tr key={m.id} className="align-top hover:bg-slate-50/70">
              <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600"><div>{new Date(m.createdAt).toLocaleDateString("vi-VN")}</div><div className="mt-0.5 text-slate-400">{new Date(m.createdAt).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}</div></td>
              <td className="px-4 py-3"><span className={`inline-flex rounded-[2px] px-2 py-1 text-xs font-bold ${movementTone[m.type] || "bg-slate-100 text-slate-700"}`}>{labels[m.type] || m.type}</span><p className="mt-1.5 font-semibold text-slate-800">{movementSummary(m)}</p><p className="mt-1 text-sm text-slate-700">{m.variant.product.name}</p><p className="mt-0.5 text-xs text-slate-500">SKU: {m.variant.sku || "Chưa có SKU"}{m.warehouse?.name ? ` · ${m.warehouse.name}` : ""}</p></td>
              <td className="px-4 py-3"><div className="grid min-w-[350px] grid-cols-3 gap-2"><div className="rounded-[2px] bg-slate-50 px-2.5 py-2"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Tồn thực tế</p><p className="mt-1 whitespace-nowrap font-semibold tabular-nums text-slate-800">{transition(m.quantityBefore, m.quantityAfter)}</p></div><div className="rounded-[2px] bg-violet-50/70 px-2.5 py-2"><p className="text-xs font-semibold uppercase tracking-wide text-violet-700">Đang giữ</p><p className="mt-1 whitespace-nowrap font-semibold tabular-nums text-slate-800">{transition(m.reservedBefore, m.reservedAfter)}</p></div><div className="rounded-[2px] bg-blue-50/70 px-2.5 py-2"><p className="text-xs font-semibold uppercase tracking-wide text-blue-700">Có thể bán</p><p className="mt-1 whitespace-nowrap font-semibold tabular-nums text-slate-800">{transition(availableBefore, availableAfter)}</p></div></div></td>
              <td className="max-w-[300px] px-4 py-3"><div className="flex flex-col items-start gap-1.5">{m.referenceType === "ORDER" && m.referenceId ? <Link href={`/admin/orders/${m.referenceId}`} className="cursor-pointer font-semibold text-vnx-primary hover:underline">Mở đơn hàng liên quan</Link> : null}<p className="whitespace-pre-wrap break-words text-xs leading-5 text-slate-600">{m.note || "Không có ghi chú"}</p><p className="text-xs text-slate-400">Người thực hiện: {m.createdBy?.fullName || m.createdBy?.email || "Hệ thống"}</p></div></td>
            </tr>;
          })}
          {!loading && !data?.data.length && <tr><td colSpan={4} className="p-10 text-center text-slate-500">Chưa có biến động kho phù hợp.</td></tr>}
        </tbody>
      </table>
    </div>
    <footer className="flex items-center justify-between text-sm text-slate-600"><span>{data?.meta.total ?? 0} biến động</span><div className="flex items-center gap-2"><button type="button" disabled={page <= 1} onClick={() => setPage((v) => v - 1)} className="cursor-pointer rounded-[2px] border p-2 disabled:cursor-not-allowed disabled:opacity-40"><ChevronLeft className="h-4 w-4"/></button><span>Trang {data?.meta.page ?? page} / {Math.max(1, data?.meta.totalPages ?? 1)}</span><button type="button" disabled={page >= (data?.meta.totalPages ?? 1)} onClick={() => setPage((v) => v + 1)} className="cursor-pointer rounded-[2px] border p-2 disabled:cursor-not-allowed disabled:opacity-40"><ChevronRight className="h-4 w-4"/></button></div></footer>
    </>}
  </section>;
}
