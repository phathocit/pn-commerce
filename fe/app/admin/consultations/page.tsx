"use client";

import { useCallback, useEffect, useState } from "react";
import { CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, ClipboardList, ExternalLink, Mail, MailCheck, Phone, RefreshCw, Search, Send, Save, X } from "lucide-react";
import { AdminScrollArea } from "../components/admin-scroll-area";
import { getConsultationRequest, getConsultationRequests, retryConsultationEmail, updateConsultationRequest, type ConsultationList, type ConsultationStatus } from "@/lib/api/admin-consultations";
import { consultationServices } from "@/lib/consultation-services";
import { parsePcQuoteDetails } from "@/lib/admin-consultation-details";
import { AdminTableLoadingRows } from "@/components/shared/route-skeletons";

const statusLabel: Record<ConsultationStatus, string> = { NEW: "Mới", IN_PROGRESS: "Đang xử lý", CONTACTED: "Đã liên hệ", COMPLETED: "Hoàn tất", NOT_QUALIFIED: "Không phù hợp" };
const statusStyle: Record<ConsultationStatus, string> = { NEW: "bg-cyan-50 text-cyan-800", IN_PROGRESS: "bg-blue-50 text-blue-800", CONTACTED: "bg-amber-50 text-amber-800", COMPLETED: "bg-emerald-50 text-emerald-800", NOT_QUALIFIED: "bg-slate-100 text-slate-600" };
const emailLabel = { PENDING: "Chưa gửi", SENT: "Đã gửi", FAILED: "Gửi thất bại" };
export default function AdminConsultationsPage() {
  const [data, setData] = useState<ConsultationList | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [queryInput, setQueryInput] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [serviceSlug, setServiceSlug] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [draftStatus, setDraftStatus] = useState<ConsultationStatus>("NEW");
  const [draftNote, setDraftNote] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(queryInput.trim()), 450);
    return () => window.clearTimeout(timer);
  }, [queryInput]);

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const requestedId = new URLSearchParams(window.location.search).get("id");
      const result = await getConsultationRequests({ page, q: query, status, serviceSlug, dateFrom, dateTo });
      if (requestedId && !result.items.some((item) => item.id === requestedId)) {
        try {
          const requested = await getConsultationRequest(requestedId);
          setData({ ...result, items: [requested, ...result.items] });
          setSelectedId(requestedId);
          return;
        } catch { /* The notification may refer to a request that has since been removed. */ }
      }
      setData(result);
      setSelectedId((current) => requestedId && result.items.some((item) => item.id === requestedId)
        ? requestedId
        : current && result.items.some((item) => item.id === current) ? current : result.items[0]?.id ?? "");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Không tải được yêu cầu tư vấn."); }
    finally { setLoading(false); }
  }, [page, query, status, serviceSlug, dateFrom, dateTo]);
  useEffect(() => { const timer = window.setTimeout(() => { void load(); }, 0); return () => window.clearTimeout(timer); }, [load, reload]);

  const selected = data?.items.find((item) => item.id === selectedId) ?? null;
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (selected) { setDraftStatus(selected.status); setDraftNote(selected.internalNote ?? ""); }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [selected]);

  async function saveChanges() {
    if (!selected) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const updated = await updateConsultationRequest(selected.id, { status: draftStatus, internalNote: draftNote });
      setData((current) => current ? { ...current, items: current.items.map((item) => item.id === updated.id ? updated : item) } : current);
      setNotice("Đã lưu trạng thái và ghi chú.");
      setReload((value) => value + 1);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Không lưu được thay đổi."); }
    finally { setSaving(false); }
  }

  async function resendEmail() {
    if (!selected) return;
    setRetrying(true); setError(""); setNotice("");
    try {
      const updated = await retryConsultationEmail(selected.id);
      setData((current) => current ? { ...current, items: current.items.map((item) => item.id === updated.id ? updated : item) } : current);
      setNotice("Đã gửi lại email thông báo thành công.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Chưa gửi lại được email."); setReload((value) => value + 1); }
    finally { setRetrying(false); }
  }

  return <section className="flex h-full min-h-0 w-full flex-col gap-4">
    <div className="flex shrink-0 flex-wrap items-start justify-between gap-3">
      <div><h1 className="text-2xl font-bold text-slate-900">Yêu cầu tư vấn</h1><p className="mt-1 text-sm text-slate-500">Lưu và theo dõi các yêu cầu từ khách hàng; email chỉ là thông báo.</p></div>
      <button type="button" onClick={() => setReload((value) => value + 1)} disabled={loading} title="Làm mới" aria-label="Làm mới yêu cầu tư vấn" className="grid h-10 w-10 cursor-pointer place-items-center rounded-[2px] border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /></button>
    </div>
    {error && <p role="alert" className="shrink-0 rounded-[2px] border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">{error}</p>}
    {notice && <p role="status" className="flex shrink-0 items-center gap-2 rounded-[2px] border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800"><CheckCircle2 className="h-4 w-4" />{notice}</p>}

    <div className="flex shrink-0 flex-col gap-2 rounded-[2px] border border-slate-200 bg-white p-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative flex min-w-[260px] flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={queryInput} onChange={(event) => { setQueryInput(event.target.value); setPage(1); }} placeholder="Tên, email, số điện thoại, dịch vụ..." className="h-10 w-full rounded-[2px] border border-slate-300 bg-white pl-9 pr-3 text-sm outline-none focus:border-vnx-primary" /></label>
        <select value={status} onChange={(event) => { setPage(1); setStatus(event.target.value); }} aria-label="Lọc theo trạng thái" className="h-10 cursor-pointer rounded-[2px] border border-slate-300 bg-white px-3 text-sm"><option value="">Tất cả trạng thái</option>{Object.entries(statusLabel).map(([value, label]) => <option key={value} value={value}>{label}{data?.statusCounts[value as ConsultationStatus] ? ` (${data.statusCounts[value as ConsultationStatus]})` : ""}</option>)}</select>
        <select value={serviceSlug} onChange={(event) => { setPage(1); setServiceSlug(event.target.value); }} aria-label="Lọc theo loại dịch vụ" className="h-10 min-w-48 cursor-pointer rounded-[2px] border border-slate-300 bg-white px-3 text-sm"><option value="">Tất cả dịch vụ</option>{consultationServices.map((service) => <option key={service.slug} value={service.slug}>{service.label}</option>)}<option value="other">Dịch vụ khác</option><option value="general">Tư vấn chung</option></select>
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold text-slate-600"><CalendarDays className="h-4 w-4 text-slate-400" />Ngày gửi</span>
        <label className="flex h-10 items-center gap-2 text-xs text-slate-500">Từ<input aria-label="Ngày gửi từ" type="date" value={dateFrom} max={dateTo || undefined} onChange={(event) => { setPage(1); setDateFrom(event.target.value); }} className="h-10 cursor-pointer rounded-[2px] border border-slate-300 bg-white px-2 text-sm text-slate-800 outline-none focus:border-vnx-primary" /></label>
        <label className="flex h-10 items-center gap-2 text-xs text-slate-500">Đến<input aria-label="Ngày gửi đến" type="date" value={dateTo} min={dateFrom || undefined} onChange={(event) => { setPage(1); setDateTo(event.target.value); }} className="h-10 cursor-pointer rounded-[2px] border border-slate-300 bg-white px-2 text-sm text-slate-800 outline-none focus:border-vnx-primary" /></label>
        {(dateFrom || dateTo) && <button type="button" onClick={() => { setPage(1); setDateFrom(""); setDateTo(""); }} className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-[2px] px-2 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900" aria-label="Xóa lọc ngày"><X className="h-3.5 w-3.5" />Xóa ngày</button>}
      </div>
      <div className="flex min-h-7 items-center border-t border-slate-100 pt-2 text-sm text-slate-500" aria-live="polite">{data?.pagination.total ?? 0} tư vấn phù hợp</div>
    </div>

    <div className="grid min-h-0 flex-1 gap-4 xl:grid-cols-[minmax(0,0.9fr)_minmax(440px,1fr)] 2xl:grid-cols-[minmax(0,1fr)_minmax(560px,1fr)]">
      <div className="flex min-h-0 flex-col overflow-hidden rounded-[2px] border border-slate-200 bg-white">
        <AdminScrollArea><table className="w-full min-w-[680px] text-left text-sm"><thead className="sticky top-0 z-[1] bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3">Khách hàng</th><th className="px-4 py-3">Dịch vụ</th><th className="px-4 py-3">Trạng thái</th><th className="px-4 py-3">Email</th><th className="px-4 py-3">Thời gian</th></tr></thead><tbody className="divide-y divide-slate-100">
          {loading && <AdminTableLoadingRows columns={5} rows={5} />}
          {!loading && data?.items.map((item) => <tr key={item.id} onClick={() => { setSelectedId(item.id); setNotice(""); }} className={`cursor-pointer transition-colors hover:bg-[#edf7dc]/60 ${selectedId === item.id ? "bg-blue-50" : ""}`}><td className="px-4 py-3"><p className="font-semibold text-slate-900">{item.name}</p><p className="mt-0.5 text-xs text-slate-500">{item.phone}</p></td><td className="max-w-48 px-4 py-3"><p className="truncate text-slate-700">{item.serviceName}</p>{item.company && <p className="mt-0.5 truncate text-xs text-slate-500">{item.company}</p>}</td><td className="px-4 py-3"><span className={`whitespace-nowrap rounded-[2px] px-2 py-1 text-xs font-semibold ${statusStyle[item.status]}`}>{statusLabel[item.status]}</span></td><td className="px-4 py-3"><span className={`whitespace-nowrap text-xs ${item.emailStatus === "SENT" ? "text-emerald-700" : item.emailStatus === "FAILED" ? "text-red-700" : "text-amber-700"}`}>{emailLabel[item.emailStatus]}</span></td><td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">{new Date(item.createdAt).toLocaleString("vi-VN")}</td></tr>)}
          {!loading && !error && data?.items.length === 0 && <tr><td colSpan={5} className="p-10 text-center text-sm text-slate-500"><ClipboardList className="mx-auto mb-2 h-6 w-6 text-slate-300" />Chưa có yêu cầu phù hợp.</td></tr>}
        </tbody></table></AdminScrollArea>
        <div className="flex shrink-0 items-center justify-between border-t border-slate-100 px-4 py-2.5 text-xs text-slate-500"><span>Trang {data?.pagination.page ?? page} / {data?.pagination.totalPages || 1}</span><div className="flex items-center gap-1"><button type="button" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={page <= 1 || loading} aria-label="Trang trước" className="grid h-8 w-8 cursor-pointer place-items-center rounded-[2px] border border-slate-200 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"><ChevronLeft className="h-4 w-4" /></button><button type="button" onClick={() => setPage((value) => value + 1)} disabled={!data || page >= data.pagination.totalPages || loading} aria-label="Trang sau" className="grid h-8 w-8 cursor-pointer place-items-center rounded-[2px] border border-slate-200 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"><ChevronRight className="h-4 w-4" /></button></div></div>
      </div>

      <section className="flex min-h-0 flex-col overflow-hidden rounded-[2px] border border-slate-200 bg-white">
        {selected ? <>
          <header className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-100 px-5 py-4"><div className="min-w-0"><div className="flex items-center gap-2"><h2 className="truncate text-lg font-bold text-slate-900">{selected.name}</h2><span className={`shrink-0 rounded-[2px] px-2 py-1 text-xs font-semibold ${statusStyle[selected.status]}`}>{statusLabel[selected.status]}</span></div><p className="mt-1 text-xs text-slate-500">Gửi lúc {new Date(selected.createdAt).toLocaleString("vi-VN")}</p></div><ClipboardList className="h-5 w-5 shrink-0 text-cyan-700" /></header>
          <AdminScrollArea className="px-5 py-4">
            <div className="grid gap-3 text-sm">
              <div><p className="text-xs font-bold uppercase tracking-wide text-slate-400">Dịch vụ quan tâm</p><p className="mt-1 font-semibold text-slate-800">{selected.serviceName}</p></div>
              <div className="grid gap-2 rounded-[2px] bg-slate-50 p-3 text-xs sm:grid-cols-2"><a href={`tel:${selected.phone}`} className="inline-flex items-center gap-2 font-medium text-vnx-primary hover:underline"><Phone className="h-3.5 w-3.5" />{selected.phone}<ExternalLink className="h-3 w-3" /></a><a href={`mailto:${selected.email}`} className="inline-flex min-w-0 items-center gap-2 truncate font-medium text-vnx-primary hover:underline"><Mail className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{selected.email}</span><ExternalLink className="h-3 w-3 shrink-0" /></a>{selected.company && <p className="text-slate-600 sm:col-span-2">Công ty: {selected.company}</p>}</div>
              <div><p className="text-xs font-bold uppercase tracking-wide text-slate-400">{selected.serviceName === "Báo giá cấu hình PC" ? "Cấu hình cần báo giá" : "Nội dung cần tư vấn"}</p>{(() => { const quote = selected.serviceName === "Báo giá cấu hình PC" ? parsePcQuoteDetails(selected.needs) : null; return quote ? <><div className="mt-2 overflow-x-auto border border-slate-200"><table className="w-full min-w-[560px] text-left text-xs"><thead className="bg-slate-50 text-xs font-bold uppercase tracking-wide text-slate-500"><tr><th className="px-2.5 py-2">Linh kiện</th><th className="px-2.5 py-2">Sản phẩm / phiên bản / SKU</th><th className="px-2.5 py-2 text-center">SL</th><th className="px-2.5 py-2 text-right">Giá hiện có</th></tr></thead><tbody className="divide-y divide-slate-100">{quote.parts.map((part, index) => <tr key={`${part.part}-${index}`}><th scope="row" className="px-2.5 py-2 align-top font-semibold text-slate-700">{part.part}</th><td className="px-2.5 py-2"><p className="font-semibold text-slate-800">{part.product}</p><p className="mt-0.5 text-slate-600">{part.variant}</p><p className="mt-0.5 text-xs text-slate-500">SKU: {part.sku || "—"}</p></td><td className="px-2.5 py-2 text-center tabular-nums">{part.quantity || "—"}</td><td className="px-2.5 py-2 text-right font-semibold text-slate-800">{part.price || "—"}</td></tr>)}</tbody></table></div>{quote.notes.filter(Boolean).map((line, index) => <p key={index} className="mt-2 whitespace-pre-wrap text-xs leading-5 text-slate-600">{line}</p>)}</> : <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-700">{selected.needs}</p>; })()}</div>
              <div className={`rounded-[2px] border px-3 py-2 text-xs ${selected.emailStatus === "SENT" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : selected.emailStatus === "FAILED" ? "border-red-200 bg-red-50 text-red-800" : "border-amber-200 bg-amber-50 text-amber-800"}`}><div className="flex items-center gap-2 font-semibold"><MailCheck className="h-4 w-4" />Thông báo email: {emailLabel[selected.emailStatus]}</div>{selected.emailError && <p className="mt-1 break-words">{selected.emailError}</p>}{selected.emailStatus === "FAILED" && <button type="button" onClick={() => void resendEmail()} disabled={retrying} className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-[2px] border border-current/30 px-2 py-1 font-semibold hover:bg-white/70 disabled:opacity-50"><Send className="h-3 w-3" />{retrying ? "Đang gửi lại…" : "Gửi lại email"}</button>}</div>
              <div className="grid gap-3 border-t border-slate-100 pt-3"><label className="grid gap-1.5 text-xs font-semibold text-slate-600">Trạng thái xử lý<select value={draftStatus} onChange={(event) => setDraftStatus(event.target.value as ConsultationStatus)} className="h-10 rounded-[2px] border border-slate-300 bg-white px-3 text-sm font-normal text-slate-800"><option value="NEW">Mới</option><option value="IN_PROGRESS">Đang xử lý</option><option value="CONTACTED">Đã liên hệ</option><option value="COMPLETED">Hoàn tất</option><option value="NOT_QUALIFIED">Không phù hợp</option></select></label><label className="grid gap-1.5 text-xs font-semibold text-slate-600">Ghi chú nội bộ<textarea value={draftNote} onChange={(event) => setDraftNote(event.target.value)} maxLength={4000} rows={4} placeholder="Ghi lại nội dung liên hệ hoặc bước tiếp theo..." className="resize-y rounded-[2px] border border-slate-300 p-3 text-sm font-normal text-slate-800 outline-none focus:border-vnx-primary" /></label><button type="button" onClick={() => void saveChanges()} disabled={saving || (draftStatus === selected.status && draftNote === (selected.internalNote ?? ""))} className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-[2px] bg-vnx-primary px-4 text-sm font-semibold text-white hover:bg-vnx-primary-hover disabled:cursor-not-allowed disabled:opacity-50"><Save className="h-4 w-4" />{saving ? "Đang lưu…" : "Lưu xử lý"}</button></div>
            </div>
          </AdminScrollArea>
        </> : <div className="flex h-full flex-col items-center justify-center px-6 text-center text-sm text-slate-500"><ClipboardList className="mb-3 h-8 w-8 text-slate-300" /><p className="font-semibold text-slate-700">Chọn một yêu cầu để xem chi tiết</p><p className="mt-1 text-xs">Thông tin khách hàng và ghi chú xử lý sẽ hiển thị tại đây.</p></div>}
      </section>
    </div>
  </section>;
}
