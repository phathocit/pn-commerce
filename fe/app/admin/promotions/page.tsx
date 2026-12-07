"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { BadgePercent, ChevronDown, Layers3, Plus, TicketPercent, X } from "lucide-react";
import { AdminPageHeading, AdminPagination, AdminSearchToolbar } from "../components/admin-list-controls";
import { AdminScrollArea } from "../components/admin-scroll-area";
import { confirmAdminModalClose } from "@/lib/confirm-admin-modal-close";
import {
  createProductDiscount, createPromotionCoupon, getProductDiscounts, getProductDiscountCampaigns, getProductDiscountCampaign, getPromotionCoupons,
  getBulkDiscountCategories, searchBulkDiscountProducts, updateProductDiscount, updateProductDiscountCampaign, updatePromotionCoupon,
  type BulkDiscountCategory, type BulkDiscountProduct, type BulkDiscountVariant, type ProductDiscount, type ProductDiscountCampaign, type PromotionCoupon, type PromotionPage,
} from "@/lib/api/promotions";
import { BulkDiscountDialog } from "./bulk-discount-dialog";

type Tab = "discounts" | "coupons";
type Editor = { kind: "discount"; value?: ProductDiscount } | { kind: "coupon"; value?: PromotionCoupon } | null;
const nowLocal = () => toLocalDateTime(new Date());
function toLocalDateTime(value: Date | string) {
  const date = new Date(value);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}
const asIso = (value: string) => new Date(value).toISOString();
const vnParts = (value: Date | string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", ...options }).formatToParts(new Date(value));
const vnDate = (value: Date | string) => { const parts = vnParts(value, { year: "numeric", month: "2-digit", day: "2-digit" }); return `${parts.find((part) => part.type === "year")?.value}-${parts.find((part) => part.type === "month")?.value}-${parts.find((part) => part.type === "day")?.value}`; };
const vnBoundaryIso = (date: string, end = false) => {
  const boundary = new Date(`${date}T00:00:00.000+07:00`);
  if (end) boundary.setUTCDate(boundary.getUTCDate() + 1);
  return boundary.toISOString();
};
const minuteOfDay = (time: string) => { const [hour, minute] = time.split(":").map(Number); return hour * 60 + minute; };
const minuteLabel = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
const vnd = (value: string | number | null | undefined) => value == null ? "—" : `${new Intl.NumberFormat("vi-VN").format(Number(value))} ₫`;
const formatVndInput = (value: string) => value ? new Intl.NumberFormat("vi-VN").format(Number(value)) : "";
const digitsOnly = (value: string) => value.replace(/\D/g, "");
const dateLabel = (value: string | null) => value ? new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" }).format(new Date(value)) : "Chưa đặt ngày kết thúc";
const dateOnlyLabel = (value: Date | string) => new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(value));
function discountState(item: { status: string; startAt: string; endAt: string | null; scheduleType?: "DATE_RANGE" | "DAILY_WINDOW"; dailyStartMinute?: number | null; dailyEndMinute?: number | null }) {
  const now = Date.now();
  if (item.status === "INACTIVE") return "Đã tắt";
  const startsAt = new Date(item.startAt).getTime();
  const endsAt = item.endAt ? new Date(item.endAt).getTime() : Number.NaN;
  if (!Number.isFinite(startsAt) || !Number.isFinite(endsAt) || endsAt <= startsAt) return "Cần rà soát hạn";
  const dailyStartMinute = item.dailyStartMinute;
  const dailyEndMinute = item.dailyEndMinute;
  if (item.scheduleType === "DAILY_WINDOW" && (dailyStartMinute == null || dailyEndMinute == null || !Number.isInteger(dailyStartMinute) || !Number.isInteger(dailyEndMinute) || dailyStartMinute < 0 || dailyStartMinute > 1439 || dailyEndMinute < 1 || dailyEndMinute > 1439 || dailyStartMinute >= dailyEndMinute)) return "Cần rà soát khung giờ";
  if (now < startsAt) return "Sắp diễn ra";
  if (now >= endsAt) return "Đã hết hạn";
  if (item.scheduleType === "DAILY_WINDOW") {
    if (dailyStartMinute == null || dailyEndMinute == null) return "Cần rà soát khung giờ";
    const parts = vnParts(new Date(), { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    const currentMinute = Number(parts.find((part) => part.type === "hour")?.value) * 60 + Number(parts.find((part) => part.type === "minute")?.value);
    if (currentMinute < dailyStartMinute || currentMinute >= dailyEndMinute) return "Ngoài khung giờ";
  }
  return "Đang giảm giá";
}
function statusTone(status: string) {
  return status === "Đang giảm giá" ? "bg-emerald-50 text-emerald-700" : status.startsWith("Cần rà soát") || status === "Ngoài khung giờ" ? "bg-amber-50 text-amber-800" : status === "Sắp diễn ra" ? "bg-blue-50 text-blue-700" : "bg-slate-100 text-slate-600";
}
function discountPeriodLabel(item: Pick<ProductDiscount, "startAt" | "endAt" | "scheduleType" | "dailyStartMinute" | "dailyEndMinute">) {
  if (!item.endAt) return "Chưa đặt ngày kết thúc";
  const dates = `${dateOnlyLabel(item.startAt)} – ${dateOnlyLabel(new Date(new Date(item.endAt).getTime() - 1))}`;
  return item.scheduleType === "DAILY_WINDOW" && item.dailyStartMinute != null && item.dailyEndMinute != null
    ? `${dates} · mỗi ngày ${minuteLabel(item.dailyStartMinute)}–${minuteLabel(item.dailyEndMinute)}`
    : dates;
}
const COUPON_CODE_PREFIX = "PNTECH";
const emptyCoupon = () => ({ code: COUPON_CODE_PREFIX, name: "", description: "", discountType: "PERCENTAGE" as const, discountValue: "", allowOnDiscountedProducts: false, minimumOrderAmount: "", maximumDiscountAmount: "", usageLimit: "", usageLimitPerUser: "", startAt: nowLocal(), endAt: "", status: "ACTIVE" as const });

export default function PromotionsPage() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [tab, setTab] = useState<Tab>(() => searchParams.get("tab") === "coupons" ? "coupons" : "discounts");
  const [discountView, setDiscountView] = useState<"individual" | "campaigns">(() => searchParams.get("view") === "campaigns" ? "campaigns" : "individual");
  const [discounts, setDiscounts] = useState<PromotionPage<ProductDiscount> | null>(null);
  const [campaigns, setCampaigns] = useState<PromotionPage<ProductDiscountCampaign> | null>(null);
  const [coupons, setCoupons] = useState<PromotionPage<PromotionCoupon> | null>(null);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [editor, setEditor] = useState<Editor>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [campaignDetails, setCampaignDetails] = useState<(ProductDiscountCampaign & { discounts: ProductDiscount[] }) | null>(null);
  const [campaignEditor, setCampaignEditor] = useState<(ProductDiscountCampaign & { discounts: ProductDiscount[] }) | null>(null);
  const [campaignLoading, setCampaignLoading] = useState(false);

  const updateUrl = (nextTab: Tab, nextView: "individual" | "campaigns") => {
    const params = new URLSearchParams(searchParams.toString());
    if (nextTab === "discounts") params.delete("tab"); else params.set("tab", nextTab);
    if (nextView === "individual") params.delete("view"); else params.set("view", nextView);
    router.replace(`${pathname}${params.size ? `?${params}` : ""}`, { scroll: false });
  };

  useEffect(() => {
    setTab(searchParams.get("tab") === "coupons" ? "coupons" : "discounts");
    setDiscountView(searchParams.get("view") === "campaigns" ? "campaigns" : "individual");
  }, [searchParams]);

  useEffect(() => {
    let alive = true;
    const load = tab === "discounts" ? discountView === "individual"
      ? getProductDiscounts({ page, limit: 20, status, q: query })
      : getProductDiscountCampaigns({ page, limit: 20, status, q: query })
      : getPromotionCoupons({ page, limit: 20, status, q: query });
    load.then((data) => { if (!alive) return; if (tab === "discounts" && discountView === "individual") setDiscounts(data as PromotionPage<ProductDiscount>); else if (tab === "discounts") setCampaigns(data as PromotionPage<ProductDiscountCampaign>); else setCoupons(data as PromotionPage<PromotionCoupon>); })
      .catch((reason: Error) => { if (alive) setError(reason.message || "Không tải được danh sách khuyến mãi."); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [tab, discountView, page, status, query, refresh]);

  const startLoad = () => { setLoading(true); setError(""); };
  const notifyReload = (text: string) => { setMessage(text); setEditor(null); startLoad(); setRefresh((value) => value + 1); };
  const changeStatus = async (item: ProductDiscount | PromotionCoupon) => {
    try {
      const nextStatus = item.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
      if ("variant" in item) await updateProductDiscount(item.id, { status: nextStatus });
      else await updatePromotionCoupon(item.id, { status: nextStatus });
      notifyReload(nextStatus === "ACTIVE" ? "Đã bật lại." : "Đã ngừng chương trình.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Không cập nhật được trạng thái."); }
  };
  const changeCampaignStatus = async (item: ProductDiscountCampaign) => {
    try {
      const nextStatus = item.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
      await updateProductDiscountCampaign(item.id, { status: nextStatus });
      notifyReload(nextStatus === "ACTIVE" ? "Đã bật lại toàn bộ đợt giảm giá." : "Đã ngừng toàn bộ đợt giảm giá.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Không cập nhật được đợt giảm giá."); }
  };
  const openCampaignDetails = async (item: ProductDiscountCampaign) => {
    setCampaignLoading(true); setError("");
    try { setCampaignDetails(await getProductDiscountCampaign(item.id)); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Không tải được chi tiết đợt giảm giá."); }
    finally { setCampaignLoading(false); }
  };
  const campaignSaved = (name: string) => {
    setBulkOpen(false); setDiscountView("campaigns"); updateUrl(tab, "campaigns"); setPage(1); setStatus(""); setMessage(`Đã tạo đợt giảm giá “${name}”.`); startLoad(); setRefresh((value) => value + 1);
  };

  return <section className="flex h-full min-h-0 w-full flex-col gap-3">
    <AdminPageHeading title="Khuyến mãi" description="Quản lý riêng giảm giá theo phiên bản và mã voucher theo đơn hàng." action={<div className="flex flex-wrap gap-2">{tab === "discounts" && <button type="button" onClick={() => setBulkOpen(true)} className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-[2px] border border-vnx-primary px-4 text-sm font-bold text-vnx-primary hover:bg-[#edf7dc]"><Layers3 className="h-4 w-4"/>Tạo giảm giá hàng loạt</button>}<button type="button" onClick={() => setEditor(tab === "discounts" ? { kind: "discount" } : { kind: "coupon" })} className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-[2px] bg-vnx-primary px-4 text-sm font-bold text-white hover:bg-vnx-primary-hover"><Plus className="h-4 w-4"/>{tab === "discounts" ? "Tạo giảm giá" : "Tạo voucher"}</button></div>} />
    <div role="tablist" aria-label="Loại khuyến mãi" className="flex shrink-0 gap-1 border-b border-slate-200">
      <button role="tab" aria-selected={tab === "discounts"} onClick={() => { startLoad(); setTab("discounts"); updateUrl("discounts", discountView); setPage(1); setStatus(""); setMessage(""); }} className={`inline-flex h-10 cursor-pointer items-center gap-2 border-b-2 px-4 text-sm font-semibold ${tab === "discounts" ? "border-vnx-primary text-vnx-primary" : "border-transparent text-slate-500 hover:text-slate-800"}`}><BadgePercent className="h-4 w-4"/>Giảm giá sản phẩm</button>
      <button role="tab" aria-selected={tab === "coupons"} onClick={() => { startLoad(); setTab("coupons"); updateUrl("coupons", discountView); setPage(1); setStatus(""); setMessage(""); }} className={`inline-flex h-10 cursor-pointer items-center gap-2 border-b-2 px-4 text-sm font-semibold ${tab === "coupons" ? "border-vnx-primary text-vnx-primary" : "border-transparent text-slate-500 hover:text-slate-800"}`}><TicketPercent className="h-4 w-4"/>Voucher</button>
    </div>
    {tab === "discounts" && <div role="tablist" aria-label="Cách quản lý giảm giá" className="flex shrink-0 gap-1">
      <button type="button" role="tab" aria-selected={discountView === "individual"} onClick={() => { startLoad(); setDiscountView("individual"); updateUrl("discounts", "individual"); setPage(1); setQuery(""); setStatus(""); }} className={`h-9 cursor-pointer rounded-[2px] px-3 text-sm font-semibold ${discountView === "individual" ? "bg-blue-50 text-vnx-primary" : "text-slate-600 hover:bg-slate-100"}`}>Theo phiên bản</button>
      <button type="button" role="tab" aria-selected={discountView === "campaigns"} onClick={() => { startLoad(); setDiscountView("campaigns"); updateUrl("discounts", "campaigns"); setPage(1); setQuery(""); setStatus(""); }} className={`h-9 cursor-pointer rounded-[2px] px-3 text-sm font-semibold ${discountView === "campaigns" ? "bg-blue-50 text-vnx-primary" : "text-slate-600 hover:bg-slate-100"}`}>Đợt giảm giá hàng loạt</button>
    </div>}
    <AdminSearchToolbar value={query} onChange={(value) => { startLoad(); setQuery(value); setPage(1); }} placeholder={tab === "discounts" ? discountView === "individual" ? "Tìm theo sản phẩm hoặc SKU" : "Tìm theo tên đợt giảm giá" : "Tìm theo mã hoặc tên voucher"} onRefresh={() => { startLoad(); setRefresh((value) => value + 1); }} refreshing={loading} filters={<select value={status} onChange={(event) => { startLoad(); setStatus(event.target.value); setPage(1); }} className="h-10 rounded-[2px] border border-slate-300 bg-white px-3 text-sm"><option value="">Mọi trạng thái</option><option value="ACTIVE">Đang bật</option><option value="INACTIVE">Đã tắt</option></select>} summary={tab === "discounts" ? `${discountView === "individual" ? discounts?.total ?? 0 : campaigns?.total ?? 0} ${discountView === "individual" ? "mức giảm" : "đợt giảm giá"}` : `${coupons?.total ?? 0} voucher`} />
    {error && <div role="alert" className="shrink-0 rounded-[2px] border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
    {message && <div role="status" className="shrink-0 rounded-[2px] border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{message}</div>}
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[2px] border border-slate-200 bg-white">
      <AdminScrollArea><div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left text-sm"><thead className="sticky top-0 z-[1] border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-600"><tr>{tab === "discounts" ? discountView === "individual" ? <><th className="px-4 py-3">Sản phẩm / phiên bản</th><th className="px-4 py-3">Giá gốc</th><th className="px-4 py-3">Mức giảm</th><th className="px-4 py-3">Thời gian áp dụng</th><th className="px-4 py-3">Trạng thái</th><th className="px-4 py-3 text-right">Thao tác</th></> : <><th className="px-4 py-3">Tên đợt giảm giá</th><th className="px-4 py-3">Mức giảm</th><th className="px-4 py-3">Số phiên bản</th><th className="px-4 py-3">Thời gian áp dụng</th><th className="px-4 py-3">Trạng thái</th><th className="px-4 py-3 text-right">Thao tác</th></> : <><th className="px-4 py-3">Mã / tên voucher</th><th className="px-4 py-3">Mức giảm</th><th className="px-4 py-3">Điều kiện</th><th className="px-4 py-3">Đã dùng</th><th className="px-4 py-3">Thời gian áp dụng</th><th className="px-4 py-3">Trạng thái</th><th className="px-4 py-3 text-right">Thao tác</th></>}</tr></thead><tbody className="divide-y divide-slate-100">
        {loading ? <tr><td colSpan={7} className="px-4 py-12 text-center text-slate-500">Đang tải danh sách…</td></tr> : tab === "discounts" ? discountView === "individual" ? (discounts?.items.length ? discounts.items.map((item) => { const state = discountState(item); const label = item.variant.optionValues.map(({ value }) => `${value.option.name}: ${value.value}`).join(" · "); return <tr key={item.id} className="align-top hover:bg-slate-50"><td className="px-4 py-3"><div className="font-semibold text-slate-900">{item.variant.product.name}</div><div className="mt-1 text-xs text-slate-500">{label || item.variant.sku || "Phiên bản mặc định"}{item.variant.sku ? ` · ${item.variant.sku}` : ""}</div></td><td className="px-4 py-3">{vnd(item.variant.price)}</td><td className="px-4 py-3 font-semibold text-rose-700">{item.discountType === "PERCENTAGE" ? `${item.discountValue}%` : vnd(item.discountValue)}</td><td className="px-4 py-3 text-xs leading-5 text-slate-600">{discountPeriodLabel(item)}</td><td className="px-4 py-3"><span className={`rounded-[2px] px-2 py-1 text-xs font-semibold ${statusTone(state)}`}>{state}</span></td><td className="px-4 py-3"><div className="flex justify-end gap-3"><button type="button" onClick={() => setEditor({ kind: "discount", value: item })} className="cursor-pointer font-semibold text-vnx-primary hover:underline">Sửa</button><button type="button" onClick={() => void changeStatus(item)} className="cursor-pointer text-slate-600 hover:text-red-700">{item.status === "ACTIVE" ? "Ngừng" : "Bật lại"}</button></div></td></tr>; }) : <tr><td colSpan={7} className="px-4 py-12 text-center text-slate-500">Chưa có chương trình giảm giá.</td></tr>) : (campaigns?.items.length ? campaigns.items.map((item) => { const state = discountState(item); return <tr key={item.id} className="align-top hover:bg-slate-50"><td className="px-4 py-3"><div className="font-semibold text-slate-900">{item.name}</div><div className="mt-1 text-xs text-slate-500">Đợt hàng loạt</div></td><td className="px-4 py-3 font-semibold text-rose-700">{item.discountType === "PERCENTAGE" ? `${item.discountValue}%` : vnd(item.discountValue)}</td><td className="px-4 py-3">{item._count.discounts}</td><td className="px-4 py-3 text-xs leading-5 text-slate-600">{discountPeriodLabel(item)}</td><td className="px-4 py-3"><span className={`rounded-[2px] px-2 py-1 text-xs font-semibold ${statusTone(state)}`}>{state}</span></td><td className="px-4 py-3"><div className="flex justify-end gap-3"><button type="button" onClick={() => void openCampaignDetails(item)} className="cursor-pointer font-semibold text-vnx-primary hover:underline">Xem phiên bản</button><button type="button" onClick={() => void changeCampaignStatus(item)} className="cursor-pointer text-slate-600 hover:text-red-700">{item.status === "ACTIVE" ? "Ngừng đợt" : "Bật lại"}</button></div></td></tr>; }) : <tr><td colSpan={7} className="px-4 py-12 text-center text-slate-500">Chưa có đợt giảm giá hàng loạt.</td></tr>) : (coupons?.items.length ? coupons.items.map((item) => { const state = discountState(item); return <tr key={item.id} className="align-top hover:bg-slate-50"><td className="px-4 py-3"><div className="font-mono font-bold text-slate-900">{item.code}</div><div className="mt-1 text-xs text-slate-500">{item.name}</div></td><td className="px-4 py-3 font-semibold text-rose-700">{item.discountType === "PERCENTAGE" ? `${item.discountValue}%` : vnd(item.discountValue)}</td><td className="px-4 py-3 text-xs text-slate-600"><span className="block font-medium text-slate-700">Giá trị sản phẩm đủ điều kiện tối thiểu: {vnd(item.minimumOrderAmount)}</span><span className="block">Giảm tối đa: {vnd(item.maximumDiscountAmount)}</span><span className="mt-1 block text-slate-500">{item.allowOnDiscountedProducts ? "Được tính sản phẩm đang giảm giá" : "Không tính sản phẩm đang giảm giá"} · Không gồm phí vận chuyển</span></td><td className="px-4 py-3">{item.usedCount}{item.usageLimit == null ? "" : ` / ${item.usageLimit}`}</td><td className="px-4 py-3 text-xs leading-5 text-slate-600">{dateLabel(item.startAt)}<br/>đến {dateLabel(item.endAt)}</td><td className="px-4 py-3"><span className={`rounded-[2px] px-2 py-1 text-xs font-semibold ${statusTone(state)}`}>{state}</span></td><td className="px-4 py-3"><div className="flex justify-end gap-3"><button type="button" onClick={() => setEditor({ kind: "coupon", value: item })} className="cursor-pointer font-semibold text-vnx-primary hover:underline">Sửa</button><button type="button" onClick={() => void changeStatus(item)} className="cursor-pointer text-slate-600 hover:text-red-700">{item.status === "ACTIVE" ? "Ngừng" : "Bật lại"}</button></div></td></tr>; }) : <tr><td colSpan={7} className="px-4 py-12 text-center text-slate-500">Chưa có voucher.</td></tr>)}
      </tbody></table></div></AdminScrollArea>
      <AdminPagination page={page} pages={tab === "discounts" ? discountView === "individual" ? discounts?.totalPages ?? 1 : campaigns?.totalPages ?? 1 : coupons?.totalPages ?? 1} total={tab === "discounts" ? discountView === "individual" ? discounts?.total ?? 0 : campaigns?.total ?? 0 : coupons?.total ?? 0} label={tab === "discounts" ? discountView === "individual" ? "mức giảm" : "đợt giảm giá" : "voucher"} onPageChange={(nextPage) => { startLoad(); setPage(nextPage); }}/>
    </div>
    {editor?.kind === "discount" && <DiscountEditor initial={editor.value} onClose={() => setEditor(null)} onSaved={() => notifyReload("Đã lưu chương trình giảm giá.")} onError={setError}/>}
    {editor?.kind === "coupon" && <CouponEditor initial={editor.value} onClose={() => setEditor(null)} onSaved={() => notifyReload("Đã lưu voucher.")} onError={setError}/>}
    {bulkOpen && <BulkDiscountDialog onClose={() => setBulkOpen(false)} onSaved={campaignSaved}/>}
    {campaignLoading && <Modal title="Chi tiết đợt giảm giá" onClose={() => setCampaignLoading(false)}><p className="py-8 text-center text-sm text-slate-500">Đang tải danh sách phiên bản…</p></Modal>}
    {campaignDetails && <Modal title={campaignDetails.name} onClose={() => setCampaignDetails(null)}><p className="mb-3 text-sm text-slate-600">{campaignDetails.discounts.length} phiên bản · {campaignDetails.discountType === "PERCENTAGE" ? `${campaignDetails.discountValue}%` : vnd(campaignDetails.discountValue)} · {discountPeriodLabel(campaignDetails)}</p><div className="max-h-[65vh] overflow-auto rounded-[2px] border border-slate-200"><table className="w-full min-w-[600px] text-left text-sm"><thead className="sticky top-0 bg-slate-50 text-xs text-slate-600"><tr><th className="px-3 py-2">Sản phẩm / phiên bản</th><th className="px-3 py-2">SKU</th><th className="px-3 py-2 text-right">Giá gốc</th></tr></thead><tbody className="divide-y divide-slate-100">{campaignDetails.discounts.map((discount) => <tr key={discount.id}><td className="px-3 py-2">{discount.variant.product.name}<div className="text-xs text-slate-500">{discount.variant.optionValues.map(({ value }) => `${value.option.name}: ${value.value}`).join(" · ") || "Phiên bản mặc định"}</div></td><td className="px-3 py-2">{discount.variant.sku || "—"}</td><td className="px-3 py-2 text-right">{vnd(discount.variant.price)}</td></tr>)}</tbody></table></div><div className="mt-4 flex justify-end"><button type="button" onClick={() => { setCampaignEditor(campaignDetails); setCampaignDetails(null); }} className="h-10 cursor-pointer rounded-[2px] bg-vnx-primary px-4 text-sm font-bold text-white">Sửa cả đợt</button></div></Modal>}
    {campaignEditor && <CampaignEditor campaign={campaignEditor} onClose={() => setCampaignEditor(null)} onSaved={() => { setCampaignEditor(null); setMessage("Đã cập nhật toàn bộ đợt giảm giá."); startLoad(); setRefresh((value) => value + 1); }} onError={setError}/>}
  </section>;
}

function CampaignEditor({ campaign, onClose, onSaved, onError }: { campaign: ProductDiscountCampaign & { discounts: ProductDiscount[] }; onClose: () => void; onSaved: () => void; onError: (message: string) => void }) {
  const [name, setName] = useState(campaign.name);
  const [type, setType] = useState(campaign.discountType);
  const [value, setValue] = useState(String(campaign.discountValue));
  const [scheduleType, setScheduleType] = useState(campaign.scheduleType);
  const [startDate, setStartDate] = useState(vnDate(campaign.startAt));
  const [endDate, setEndDate] = useState(vnDate(new Date(new Date(campaign.endAt).getTime() - 1)));
  const [dailyStart, setDailyStart] = useState(campaign.dailyStartMinute == null ? "09:00" : minuteLabel(campaign.dailyStartMinute));
  const [dailyEnd, setDailyEnd] = useState(campaign.dailyEndMinute == null ? "21:00" : minuteLabel(campaign.dailyEndMinute));
  const [status, setStatus] = useState(campaign.status);
  const [saving, setSaving] = useState(false);
  const [validationError, setValidationError] = useState("");
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const amount = Number(value);
    const issue = name.trim().length < 2 ? "Nhập tên đợt giảm giá."
      : !startDate || !endDate || endDate < startDate ? "Ngày kết thúc phải từ ngày bắt đầu trở đi."
        : type === "PERCENTAGE" && (!Number.isSafeInteger(amount) || amount < 1 || amount > 99) ? "Phần trăm giảm phải từ 1% đến 99%."
          : type === "FIXED" && (!Number.isSafeInteger(amount) || amount < 1_000 || amount % 1_000 !== 0) ? "Mức giảm phải là bội số 1.000 ₫."
            : scheduleType === "DAILY_WINDOW" && minuteOfDay(dailyStart) >= minuteOfDay(dailyEnd) ? "Giờ kết thúc phải sau giờ bắt đầu." : "";
    if (issue) { setValidationError(issue); return; }
    setSaving(true); setValidationError("");
    try {
      await updateProductDiscountCampaign(campaign.id, { name: name.trim(), discountType: type, discountValue: amount, scheduleType, startAt: vnBoundaryIso(startDate), endAt: vnBoundaryIso(endDate, true), dailyStartMinute: scheduleType === "DAILY_WINDOW" ? minuteOfDay(dailyStart) : null, dailyEndMinute: scheduleType === "DAILY_WINDOW" ? minuteOfDay(dailyEnd) : null, status });
      onSaved();
    } catch (reason) { onError(reason instanceof Error ? reason.message : "Không cập nhật được đợt giảm giá."); }
    finally { setSaving(false); }
  };
  return <Modal title="Sửa đợt giảm giá" onClose={onClose} confirmOnClose><form onSubmit={submit} className="space-y-3">
    <p className="text-sm text-slate-600">Thay đổi sẽ áp dụng cho cả {campaign.discounts.length} phiên bản trong đợt.</p>
    <label className="block text-sm font-medium">Tên đợt<input maxLength={120} value={name} onChange={(event) => setName(event.target.value)} className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 px-3"/></label>
    <div className="grid grid-cols-2 gap-3"><label className="text-sm font-medium">Cách giảm<select value={type} onChange={(event) => setType(event.target.value as typeof type)} className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 bg-white px-3"><option value="PERCENTAGE">Phần trăm</option><option value="FIXED">Số tiền</option></select></label><label className="text-sm font-medium">Mức giảm<input value={type === "FIXED" ? formatVndInput(value) : value} onChange={(event) => setValue(type === "FIXED" ? digitsOnly(event.target.value) : event.target.value)} inputMode="numeric" className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 px-3"/></label></div>
    <div className="grid grid-cols-2 gap-3"><label className="text-sm font-medium">Ngày bắt đầu<input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 px-2"/></label><label className="text-sm font-medium">Ngày kết thúc<input type="date" min={startDate} value={endDate} onChange={(event) => setEndDate(event.target.value)} className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 px-2"/></label></div>
    <div role="tablist" aria-label="Lịch áp dụng" className="flex border-b border-slate-200"><button type="button" role="tab" aria-selected={scheduleType === "DATE_RANGE"} onClick={() => setScheduleType("DATE_RANGE")} className={`h-10 cursor-pointer border-b-2 px-3 text-sm ${scheduleType === "DATE_RANGE" ? "border-vnx-primary text-vnx-primary" : "border-transparent text-slate-500"}`}>Theo ngày</button><button type="button" role="tab" aria-selected={scheduleType === "DAILY_WINDOW"} onClick={() => setScheduleType("DAILY_WINDOW")} className={`h-10 cursor-pointer border-b-2 px-3 text-sm ${scheduleType === "DAILY_WINDOW" ? "border-vnx-primary text-vnx-primary" : "border-transparent text-slate-500"}`}>Khung giờ mỗi ngày</button></div>
    {scheduleType === "DAILY_WINDOW" && <div className="grid grid-cols-2 gap-3"><label className="text-sm font-medium">Từ<input type="time" value={dailyStart} onChange={(event) => setDailyStart(event.target.value)} className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 px-2"/></label><label className="text-sm font-medium">Đến<input type="time" value={dailyEnd} onChange={(event) => setDailyEnd(event.target.value)} className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 px-2"/></label></div>}
    <label className="block text-sm font-medium">Trạng thái<select value={status} onChange={(event) => setStatus(event.target.value as typeof status)} className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 bg-white px-3"><option value="ACTIVE">Đang bật</option><option value="INACTIVE">Đã tắt</option></select></label>
    {validationError && <p role="alert" className="rounded-[2px] bg-red-50 px-3 py-2 text-sm text-red-700">{validationError}</p>}
    <EditorActions saving={saving} onClose={onClose}/>
  </form></Modal>;
}

function DiscountEditor({ initial, onClose, onSaved, onError }: { initial?: ProductDiscount; onClose: () => void; onSaved: () => void; onError: (message: string) => void }) {
  const [query, setQuery] = useState(""); const [categories, setCategories] = useState<BulkDiscountCategory[]>([]); const [categoriesLoading, setCategoriesLoading] = useState(true); const [expandedCategory, setExpandedCategory] = useState<string | null>(null);
  const [products, setProducts] = useState<PromotionPage<BulkDiscountProduct> | null>(null); const [page, setPage] = useState(1); const [loading, setLoading] = useState(false);
  const [expandedProduct, setExpandedProduct] = useState<string | null>(null); const [selectedVariant, setSelectedVariant] = useState<(BulkDiscountVariant & { product: { id: string; name: string } }) | null>(null);
  const [variantId, setVariantId] = useState(initial?.variantId ?? "");
  const [type, setType] = useState<"PERCENTAGE" | "FIXED">(initial?.discountType ?? "PERCENTAGE"); const [value, setValue] = useState(String(initial?.discountValue ?? ""));
  const [validationError, setValidationError] = useState("");
  const [scheduleType, setScheduleType] = useState<"DATE_RANGE" | "DAILY_WINDOW">(initial?.scheduleType ?? "DATE_RANGE");
  const [startDate, setStartDate] = useState(initial ? vnDate(initial.startAt) : vnDate(new Date())); const [endDate, setEndDate] = useState(initial?.endAt ? vnDate(new Date(new Date(initial.endAt).getTime() - 1)) : "");
  const [dailyStart, setDailyStart] = useState(initial?.dailyStartMinute == null ? "09:00" : minuteLabel(initial.dailyStartMinute));
  const [dailyEnd, setDailyEnd] = useState(initial?.dailyEndMinute == null ? "21:00" : minuteLabel(initial.dailyEndMinute));
  const [status, setStatus] = useState<"ACTIVE" | "INACTIVE">(initial?.status ?? "ACTIVE"); const [saving, setSaving] = useState(false);
  useEffect(() => { if (initial) return; let alive = true; void getBulkDiscountCategories().then((items) => { if (alive) setCategories(items); }).catch((reason: Error) => onError(reason.message)).finally(() => { if (alive) setCategoriesLoading(false); }); return () => { alive = false; }; }, [initial, onError]);
  useEffect(() => {
    if (initial || !expandedCategory) { setProducts(null); return; }
    let alive = true;
    setLoading(true); setProducts(null);
    const timer = setTimeout(() => void searchBulkDiscountProducts({ categoryId: expandedCategory, q: query, page, limit: 12 })
      .then((result) => { if (alive) setProducts(result); })
      .catch((reason: Error) => onError(reason.message))
      .finally(() => { if (alive) setLoading(false); }), 250);
    return () => { alive = false; clearTimeout(timer); };
  }, [query, page, expandedCategory, initial, onError]);
  const basePrice = Number(initial?.variant.price ?? selectedVariant?.price);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const amount = Number(value);
    const error = !initial && !variantId ? "Hãy chọn phiên bản sản phẩm."
      : !startDate || !endDate || endDate < startDate ? "Ngày kết thúc phải từ ngày bắt đầu trở đi."
        : type === "PERCENTAGE" && (!Number.isInteger(amount) || amount < 1 || amount > 99) ? "Phần trăm giảm phải là số nguyên từ 1% đến 99%."
          : type === "FIXED" && (!Number.isSafeInteger(amount) || amount < 1_000 || amount % 1_000 !== 0 || !Number.isFinite(basePrice) || amount >= basePrice) ? "Mức giảm phải là bội số 1.000 ₫ và nhỏ hơn giá gốc."
            : scheduleType === "DAILY_WINDOW" && (!dailyStart || !dailyEnd || minuteOfDay(dailyStart) >= minuteOfDay(dailyEnd)) ? "Giờ kết thúc phải sau giờ bắt đầu trong ngày." : "";
    if (error) { setValidationError(error); return; }
    setValidationError(""); setSaving(true);
    try {
      const data = { ...(initial ? {} : { variantId }), discountType: type, discountValue: amount, scheduleType, startAt: vnBoundaryIso(startDate), endAt: vnBoundaryIso(endDate, true), dailyStartMinute: scheduleType === "DAILY_WINDOW" ? minuteOfDay(dailyStart) : null, dailyEndMinute: scheduleType === "DAILY_WINDOW" ? minuteOfDay(dailyEnd) : null, status };
      if (initial) await updateProductDiscount(initial.id, data); else await createProductDiscount(data);
      onSaved();
    } catch (reason) { onError(reason instanceof Error ? reason.message : "Không lưu được chương trình."); } finally { setSaving(false); }
  };
  return <Modal title={initial ? "Sửa chương trình giảm giá" : "Tạo giảm giá sản phẩm"} onClose={onClose} confirmOnClose><form onSubmit={submit} className="space-y-3">
    {!initial && <div>
      <label className="block text-sm font-medium">Tìm sản phẩm hoặc SKU<input disabled={!expandedCategory} value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder={expandedCategory ? "Tìm trong danh mục đang mở…" : "Mở danh mục để tìm kiếm"} className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 px-3 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"/></label>
      <div className="mt-2 max-h-64 overflow-y-auto rounded-[2px] border border-slate-200">
        {categoriesLoading ? <p className="px-3 py-5 text-center text-sm text-slate-500">Đang tải danh mục…</p> : categories.length ? categories.map((category) => { const open = expandedCategory === category.id; return <section key={category.id} className="border-b border-slate-100 last:border-0">
          <button type="button" aria-expanded={open} onClick={() => { setExpandedCategory(open ? null : category.id); setExpandedProduct(null); setPage(1); }} className="flex w-full cursor-pointer items-center justify-between px-3 py-2.5 text-left hover:bg-slate-50"><span className="text-sm font-semibold">{category.name}</span><ChevronDown size={15} className={`text-slate-500 transition-transform ${open ? "rotate-180" : ""}`}/></button>
          {open && <div className="border-t border-slate-100 bg-slate-50/60">{loading ? <p className="px-3 py-5 text-center text-xs text-slate-500">Đang tải sản phẩm…</p> : products?.items.length ? products.items.map((product) => { const eligibleVariants = product.variants.filter((variant) => variant.status === "ACTIVE" && variant.pricingMode === "FIXED" && Number(variant.price) > 0); return <div key={product.id} className="border-b border-slate-100 last:border-0">
            <button type="button" onClick={() => setExpandedProduct(expandedProduct === product.id ? null : product.id)} className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left"><span className="truncate text-sm">{product.name}</span><span className="shrink-0 text-xs text-vnx-primary">{expandedProduct === product.id ? "Thu gọn" : "Chọn phiên bản"}</span></button>
            {expandedProduct === product.id && (eligibleVariants.length ? eligibleVariants.map((variant) => <label key={variant.id} className="flex cursor-pointer items-center gap-2 border-t border-slate-100 bg-white px-3 py-2 text-xs"><input type="radio" name="discount-variant" checked={variantId === variant.id} onChange={() => { setVariantId(variant.id); setSelectedVariant({ ...variant, product: { id: product.id, name: product.name } }); setValidationError(""); }}/><span className="min-w-0 flex-1"><span className="block truncate font-medium">{variant.optionValues.map(({ value }) => value.value).join(" / ") || variant.sku || "Phiên bản mặc định"}</span><span className="text-slate-500">SKU: {variant.sku || "—"}</span></span><span className="shrink-0 font-semibold">{vnd(variant.price)}</span></label>) : <p className="px-3 py-3 text-xs text-slate-500">Sản phẩm chưa có phiên bản đang bán với giá cố định.</p>)}
          </div>; }) : <p className="px-3 py-5 text-center text-xs text-slate-500">Không tìm thấy sản phẩm.</p>}
          {products && <div className="flex items-center justify-between border-t border-slate-200 px-3 py-2 text-xs"><span>{products.total} sản phẩm · {page}/{products.totalPages}</span><span className="flex gap-2"><button type="button" disabled={page <= 1 || loading} onClick={() => setPage((current) => current - 1)} className="cursor-pointer disabled:opacity-40">Trước</button><button type="button" disabled={page >= products.totalPages || loading} onClick={() => setPage((current) => current + 1)} className="cursor-pointer disabled:opacity-40">Sau</button></span></div>}</div>}
        </section>; }) : <p className="px-3 py-5 text-center text-sm text-slate-500">Không có danh mục chứa sản phẩm phù hợp.</p>}
      </div>
      {selectedVariant && <p className="mt-2 rounded-[2px] bg-blue-50 px-3 py-2 text-xs text-slate-700">Đã chọn: <strong>{selectedVariant.product.name}</strong> · {selectedVariant.optionValues.map(({ value }) => value.value).join(" / ") || selectedVariant.sku || "Phiên bản mặc định"} · {vnd(selectedVariant.price)}</p>}
    </div>}
    {initial && <div className="rounded-[2px] bg-slate-50 px-3 py-2 text-sm font-semibold">{initial.variant.product.name} · {initial.variant.sku || "Phiên bản mặc định"}</div>}
    <div className="grid grid-cols-2 gap-3"><label className="text-sm font-medium">Cách giảm<select value={type} onChange={(event) => { setType(event.target.value as typeof type); setValidationError(""); }} className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 bg-white px-3"><option value="PERCENTAGE">Phần trăm</option><option value="FIXED">Số tiền</option></select></label><label className="text-sm font-medium">Mức giảm ({type === "PERCENTAGE" ? "% · 1–99, số nguyên" : "₫ · bội số 1.000"})<div className="relative mt-1"><input required inputMode="numeric" type="text" value={type === "FIXED" ? formatVndInput(value) : value} onChange={(event) => { setValue(type === "FIXED" ? digitsOnly(event.target.value) : event.target.value); setValidationError(""); }} className="h-10 w-full rounded-[2px] border border-slate-300 px-3 pr-10"/><span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-slate-500">{type === "PERCENTAGE" ? "%" : "₫"}</span></div>{type === "FIXED" && <span className="mt-1 block text-xs font-normal text-slate-500">Giá gốc: {vnd(Number.isFinite(basePrice) ? basePrice : null)}</span>}</label></div>
    <div role="tablist" aria-label="Kiểu thời gian giảm giá" className="flex border-b border-slate-200">
      <button type="button" role="tab" aria-selected={scheduleType === "DATE_RANGE"} onClick={() => setScheduleType("DATE_RANGE")} className={`h-10 cursor-pointer border-b-2 px-3 text-sm font-semibold ${scheduleType === "DATE_RANGE" ? "border-vnx-primary text-vnx-primary" : "border-transparent text-slate-500"}`}>Theo ngày</button>
      <button type="button" role="tab" aria-selected={scheduleType === "DAILY_WINDOW"} onClick={() => setScheduleType("DAILY_WINDOW")} className={`h-10 cursor-pointer border-b-2 px-3 text-sm font-semibold ${scheduleType === "DAILY_WINDOW" ? "border-vnx-primary text-vnx-primary" : "border-transparent text-slate-500"}`}>Theo khung giờ mỗi ngày</button>
    </div>
    <div className="grid grid-cols-2 gap-3"><label className="text-sm font-medium">Ngày bắt đầu<input required type="date" value={startDate} onChange={(event) => { setStartDate(event.target.value); setValidationError(""); }} className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 px-2"/><span className="mt-1 block text-xs font-normal text-slate-500">Bắt đầu lúc 00:00, giờ Việt Nam.</span></label><label className="text-sm font-medium">Ngày kết thúc<input required type="date" min={startDate} value={endDate} onChange={(event) => { setEndDate(event.target.value); setValidationError(""); }} className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 px-2"/><span className="mt-1 block text-xs font-normal text-slate-500">Bao gồm toàn bộ ngày này.</span></label></div>
    {scheduleType === "DAILY_WINDOW" && <><div className="grid grid-cols-2 gap-3"><label className="text-sm font-medium">Mỗi ngày, từ<input required type="time" value={dailyStart} onChange={(event) => setDailyStart(event.target.value)} className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 px-2"/></label><label className="text-sm font-medium">Đến<input required type="time" value={dailyEnd} onChange={(event) => setDailyEnd(event.target.value)} className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 px-2"/></label></div><p className="text-xs text-slate-500">Khung giờ lặp lại mỗi ngày trong khoảng ngày đã chọn, theo giờ Việt Nam.</p></>}
    {initial && <label className="block text-sm font-medium">Trạng thái<select value={status} onChange={(event) => setStatus(event.target.value as typeof status)} className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 bg-white px-3"><option value="ACTIVE">Đang bật</option><option value="INACTIVE">Đã tắt</option></select></label>}
    {validationError && <p role="alert" className="rounded-[2px] border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{validationError}</p>}
    <p className="text-xs text-slate-500">{scheduleType === "DATE_RANGE" ? "Giảm giá áp dụng liên tục từ 00:00 ngày bắt đầu đến hết 23:59 ngày kết thúc." : "Khung giờ lặp mỗi ngày trong thời gian đã chọn, theo giờ Việt Nam; không hỗ trợ qua nửa đêm."} Hết hạn tự động quay về giá gốc.</p><EditorActions saving={saving} onClose={onClose}/>
  </form></Modal>;
}

function CouponEditor({ initial, onClose, onSaved, onError }: { initial?: PromotionCoupon; onClose: () => void; onSaved: () => void; onError: (message: string) => void }) {
  const [form, setForm] = useState(() => initial ? { code: initial.code.startsWith(COUPON_CODE_PREFIX) ? initial.code : `${COUPON_CODE_PREFIX}${initial.code.replace(/^(?:XTECH)/i, "")}`, name: initial.name, description: initial.description ?? "", discountType: initial.discountType, discountValue: String(initial.discountValue), allowOnDiscountedProducts: initial.allowOnDiscountedProducts, minimumOrderAmount: String(initial.minimumOrderAmount ?? ""), maximumDiscountAmount: String(initial.maximumDiscountAmount ?? ""), usageLimit: String(initial.usageLimit ?? ""), usageLimitPerUser: String(initial.usageLimitPerUser ?? ""), startAt: toLocalDateTime(initial.startAt), endAt: toLocalDateTime(initial.endAt), status: initial.status } : emptyCoupon());
  const [saving, setSaving] = useState(false);
  const set = (key: keyof typeof form, value: string) => setForm((current) => ({ ...current, [key]: value }));
  const submit = async (event: FormEvent) => { event.preventDefault(); setSaving(true); const optionalNumber = (value: string) => value.trim() ? Number(value) : null; const data = { ...form, discountValue: Number(form.discountValue), minimumOrderAmount: optionalNumber(form.minimumOrderAmount), maximumDiscountAmount: optionalNumber(form.maximumDiscountAmount), usageLimit: optionalNumber(form.usageLimit), usageLimitPerUser: optionalNumber(form.usageLimitPerUser), startAt: asIso(form.startAt), endAt: asIso(form.endAt) }; try { if (initial) await updatePromotionCoupon(initial.id, data); else await createPromotionCoupon(data); onSaved(); } catch (reason) { onError(reason instanceof Error ? reason.message : "Không lưu được voucher."); } finally { setSaving(false); } };
  return <Modal title={initial ? "Sửa voucher" : "Tạo voucher"} onClose={onClose} confirmOnClose><form onSubmit={submit} className="grid grid-cols-2 gap-3">
    <label className="text-sm font-medium">Mã voucher<div className="mt-1 flex h-10 w-full overflow-hidden rounded-[2px] border border-slate-300 bg-white transition focus-within:border-vnx-primary focus-within:ring-2 focus-within:ring-[#dce8ce]"><span aria-label={`Tiền tố cố định ${COUPON_CODE_PREFIX}`} className="flex shrink-0 items-center border-r border-slate-300 bg-slate-50 px-3 font-mono font-bold tracking-wide text-slate-600">{COUPON_CODE_PREFIX}</span><input required maxLength={35} pattern="[A-Za-z0-9_-]{1,35}" title="Nhập 1–35 ký tự gồm chữ, số, gạch ngang hoặc gạch dưới." aria-label={`Phần mã voucher sau ${COUPON_CODE_PREFIX}`} value={form.code.slice(COUPON_CODE_PREFIX.length)} onChange={(event) => set("code", `${COUPON_CODE_PREFIX}${event.target.value.toUpperCase()}`)} className="h-full min-w-0 flex-1 !border-0 bg-transparent px-3 font-mono font-semibold uppercase tracking-wide text-slate-900 outline-none focus:!border-0 focus:!shadow-none focus:ring-0 placeholder:font-normal placeholder:tracking-normal" placeholder="SALE10"/></div></label><label className="text-sm font-medium">Tên chương trình<input required value={form.name} onChange={(event) => set("name", event.target.value)} className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 px-3"/></label>
    <label className="text-sm font-medium">Cách giảm<select value={form.discountType} onChange={(event) => set("discountType", event.target.value)} className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 bg-white px-3"><option value="PERCENTAGE">Phần trăm</option><option value="FIXED">Số tiền</option></select></label><label className="text-sm font-medium">Mức giảm ({form.discountType === "PERCENTAGE" ? "%" : "₫"})<input required inputMode={form.discountType === "PERCENTAGE" ? "decimal" : "numeric"} type="text" value={form.discountType === "FIXED" ? formatVndInput(form.discountValue) : form.discountValue} onChange={(event) => set("discountValue", form.discountType === "FIXED" ? digitsOnly(event.target.value) : event.target.value)} className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 px-3"/></label>
    <label className="text-sm font-medium">Giá trị sản phẩm đủ điều kiện tối thiểu (₫)<input inputMode="numeric" type="text" value={formatVndInput(form.minimumOrderAmount)} onChange={(event) => set("minimumOrderAmount", digitsOnly(event.target.value))} className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 px-3"/><span className="mt-1 block text-xs font-normal text-slate-500">Không tính phí vận chuyển và sản phẩm không đủ điều kiện. Sản phẩm đang giảm giá chỉ được tính khi bật tùy chọn bên dưới.</span></label><label className="text-sm font-medium">Giảm tối đa (₫)<input inputMode="numeric" type="text" value={formatVndInput(form.maximumDiscountAmount)} onChange={(event) => set("maximumDiscountAmount", digitsOnly(event.target.value))} className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 px-3"/></label>
    <label className="col-span-2 flex cursor-pointer items-start gap-2 rounded-[2px] border border-slate-200 p-3 text-sm"><input type="checkbox" checked={form.allowOnDiscountedProducts} onChange={(event) => setForm((current) => ({ ...current, allowOnDiscountedProducts: event.target.checked }))} className="mt-0.5 size-4 accent-vnx-primary"/><span><span className="block font-semibold">Cho phép áp dụng cùng giảm giá riêng của sản phẩm</span><span className="mt-1 block text-xs font-normal text-slate-500">Khi bật, voucher có thể dùng cho sản phẩm đang có chương trình giảm giá.</span></span></label>
    <label className="text-sm font-medium">Tổng lượt dùng<input type="number" min="1" value={form.usageLimit} onChange={(event) => set("usageLimit", event.target.value)} className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 px-3"/></label><label className="text-sm font-medium">Lượt dùng mỗi khách<input type="number" min="1" value={form.usageLimitPerUser} onChange={(event) => set("usageLimitPerUser", event.target.value)} className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 px-3"/></label>
    <label className="text-sm font-medium">Bắt đầu<input required type="datetime-local" value={form.startAt} onChange={(event) => set("startAt", event.target.value)} className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 px-2"/></label><label className="text-sm font-medium">Kết thúc<input required type="datetime-local" value={form.endAt} onChange={(event) => set("endAt", event.target.value)} className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 px-2"/></label>
    <label className="col-span-2 text-sm font-medium">Mô tả<input value={form.description} onChange={(event) => set("description", event.target.value)} className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 px-3"/></label>
    {initial && <label className="col-span-2 text-sm font-medium">Trạng thái<select value={form.status} onChange={(event) => set("status", event.target.value)} className="mt-1 h-10 w-full rounded-[2px] border border-slate-300 bg-white px-3"><option value="ACTIVE">Đang bật</option><option value="INACTIVE">Đã tắt</option></select></label>}
    <p className="col-span-2 text-xs text-slate-500">Voucher đã dùng không thể xóa; có thể ngừng để không áp dụng cho đơn mới.</p><div className="col-span-2"><EditorActions saving={saving} onClose={onClose}/></div>
  </form></Modal>;
}

function Modal({ title, onClose, children, confirmOnClose = false }: { title: string; onClose: () => void; children: ReactNode; confirmOnClose?: boolean }) {
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-3"><section role="dialog" aria-modal="true" aria-labelledby="promotion-editor-title" className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-[2px] bg-white p-5 shadow-xl"><header className="mb-4 flex items-center justify-between"><h2 id="promotion-editor-title" className="text-lg font-bold text-slate-900">{title}</h2><button type="button" aria-label="Đóng" onClick={() => confirmOnClose ? confirmAdminModalClose(onClose) : onClose()} className="cursor-pointer p-2 text-slate-500 hover:bg-slate-100"><X className="h-4 w-4"/></button></header>{children}</section></div>;
}
function EditorActions({ saving, onClose }: { saving: boolean; onClose: () => void }) {
  return <div className="col-span-2 flex justify-end gap-2 border-t border-slate-100 pt-3"><button type="button" onClick={() => confirmAdminModalClose(onClose)} className="h-10 cursor-pointer rounded-[2px] border border-slate-300 px-4 text-sm">Hủy</button><button disabled={saving} className="h-10 cursor-pointer rounded-[2px] bg-vnx-primary px-4 text-sm font-bold text-white disabled:opacity-50">{saving ? "Đang lưu…" : "Lưu"}</button></div>;
}
