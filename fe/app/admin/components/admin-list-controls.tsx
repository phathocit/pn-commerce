"use client";

import type { ReactNode } from "react";
import { RefreshCw, Search } from "lucide-react";

export function AdminPageHeading({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return <div className="flex shrink-0 flex-wrap items-center justify-between gap-3"><div><h1 className="text-xl font-bold text-slate-900">{title}</h1><p className="mt-1 text-sm text-slate-500">{description}</p></div>{action}</div>;
}

export function AdminSearchToolbar({ value, onChange, placeholder, onRefresh, onSearch, refreshing, filters, action, summary }: { value: string; onChange: (value: string) => void; placeholder: string; onRefresh: () => void; onSearch?: () => void; refreshing?: boolean; filters?: ReactNode; action?: ReactNode; summary?: ReactNode }) {
  return <div className="flex shrink-0 flex-col gap-2 rounded-[2px] border border-slate-200 bg-white p-3">
    <div className="flex flex-wrap items-center gap-2">
    <label className="relative min-w-[220px] flex-1"><Search aria-hidden="true" className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"/><input value={value} onChange={(event) => onChange(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && onSearch) { event.preventDefault(); onSearch(); } }} placeholder={placeholder} className="h-10 w-full rounded-[2px] border border-slate-300 pl-9 pr-3 text-sm outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]" /></label>
    {onSearch && <button type="button" onClick={onSearch} className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-[2px] bg-vnx-primary px-4 text-sm font-semibold text-white hover:bg-vnx-primary-hover"><Search className="h-4 w-4"/>Tìm</button>}
    {filters}
    <button type="button" onClick={onRefresh} disabled={refreshing} aria-label="Làm mới danh sách" title="Làm mới" className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-[2px] border border-slate-300 text-slate-600 hover:bg-slate-50 disabled:cursor-wait disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} /></button>
    {action}
    </div>
    {summary !== undefined && <div className="flex min-h-7 items-center border-t border-slate-100 pt-2 text-sm text-slate-500" aria-live="polite">{summary}</div>}
  </div>;
}

export function AdminPagination({ page, pages, onPageChange, total, label = "mục" }: { page: number; pages: number; onPageChange: (page: number) => void; total?: number; label?: string }) {
  const current = Math.min(Math.max(1, page), Math.max(1, pages));
  const start = Math.max(1, Math.min(current - 2, pages - 4));
  const end = Math.min(pages, start + 4);
  return <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white px-4 py-3 text-sm text-slate-600"><span>{total === undefined ? `Trang ${current} / ${pages}` : `${total} ${label} · Trang ${current} / ${pages}`}</span><nav aria-label="Phân trang" className="flex items-center gap-1"><button type="button" disabled={current <= 1} onClick={() => onPageChange(current - 1)} className="h-9 rounded-[2px] border border-slate-300 px-3 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40">Trước</button>{Array.from({ length: Math.max(0, end - start + 1) }, (_, index) => start + index).map((number) => <button key={number} type="button" aria-current={number === current ? "page" : undefined} onClick={() => onPageChange(number)} className={`h-9 min-w-9 rounded-[2px] border px-2 ${number === current ? "border-vnx-primary bg-vnx-primary text-white" : "border-slate-300 hover:bg-slate-50"}`}>{number}</button>)}<button type="button" disabled={current >= pages} onClick={() => onPageChange(current + 1)} className="h-9 rounded-[2px] border border-slate-300 px-3 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40">Sau</button></nav></div>;
}
