"use client";

import { useEffect, useRef, useState } from "react";
import { LoaderCircle, MapPin, Search } from "lucide-react";
import { browserApi } from "@/lib/http/browser-api";

export type VietmapAddress = {
  refId: string;
  display: string;
  addressDetail: string;
  addressFormat: "CURRENT" | "LEGACY";
  provinceCode: string | null;
  provinceName: string;
  wardCode: string | null;
  wardName: string;
  districtCode: string | null;
  districtName: string;
};
export type VietmapCoordinates = { latitude: number; longitude: number };
type Suggestion = VietmapAddress;

export function VietmapAddressInput({ onSelect, onCoordinates, onCoordinatesLoading, onFormatChange, onManualEntry, initialQuery = "", format = "CURRENT" }: {
  onSelect: (address: VietmapAddress | null) => void;
  onCoordinates?: (coordinates: VietmapCoordinates | null) => void;
  onCoordinatesLoading?: (loading: boolean) => void;
  onFormatChange?: (format: "CURRENT" | "LEGACY") => void;
  onManualEntry?: () => void;
  initialQuery?: string;
  format?: "CURRENT" | "LEGACY";
}) {
  const [query, setQuery] = useState(initialQuery);
  const [selected, setSelected] = useState(false);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [searchedQuery, setSearchedQuery] = useState("");
  const requestId = useRef(0);
  const placeRequestId = useRef(0);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const id = ++requestId.current;
    const normalizedQuery = query.trim();
    if (selected || normalizedQuery.length < 2) return;
    const timer = window.setTimeout(() => {
      setLoading(true); setError("");
      browserApi<Suggestion[]>(`/logistics/addresses/suggest?q=${encodeURIComponent(normalizedQuery)}&format=${format}`, { cache: "no-store" })
        .then((items) => { if (id === requestId.current) { setSuggestions(items); setSearchedQuery(normalizedQuery); setOpen(true); } })
        .catch((reason: Error) => { if (id === requestId.current) { setSuggestions([]); setSearchedQuery(normalizedQuery); setError(reason.message); } })
        .finally(() => { if (id === requestId.current) setLoading(false); });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [format, query, selected]);

  useEffect(() => {
    function close(event: MouseEvent) { if (!rootRef.current?.contains(event.target as Node)) setOpen(false); }
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  useEffect(() => () => { ++placeRequestId.current; }, []);

  async function choose(suggestion: Suggestion) {
    ++requestId.current;
    const placeRequest = ++placeRequestId.current;
    setLoading(Boolean(onCoordinates)); setError("");
    setSelected(true);
    setQuery(suggestion.display);
    setOpen(false);
    onSelect(suggestion);
    if (!onCoordinates) return;
    onCoordinatesLoading?.(true);
    browserApi<VietmapCoordinates>("/logistics/addresses/place", {
      method: "POST", body: JSON.stringify({ refId: suggestion.refId, format }), cache: "no-store",
    }).then((coordinates) => {
      if (placeRequestId.current === placeRequest) onCoordinates(coordinates);
    }).catch((reason: Error) => {
      if (placeRequestId.current === placeRequest) {
        onCoordinates(null);
        setError(reason.message || "Đã điền địa chỉ nhưng chưa lấy được tọa độ giao hàng.");
      }
    }).finally(() => {
      if (placeRequestId.current === placeRequest) { setLoading(false); onCoordinatesLoading?.(false); }
    });
  }

  return <div ref={rootRef} className="relative sm:col-span-2">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <label htmlFor="vietmap-address-search" className="text-sm font-semibold text-slate-700">Tìm nhanh địa chỉ <span className="font-normal text-slate-500">· VietMap</span></label>
      {onFormatChange && <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600"><input type="checkbox" checked={format === "LEGACY"} onChange={(event) => onFormatChange(event.target.checked ? "LEGACY" : "CURRENT")} className="h-4 w-4 cursor-pointer rounded border-slate-300 text-vnx-primary focus:ring-vnx-primary" />Dùng địa chỉ trước sáp nhập (có quận/huyện)</label>}
    </div>
    <div className="relative mt-1.5">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      <input id="vietmap-address-search" value={query} onFocus={() => { if (!selected) setOpen(true); }} onChange={(event) => { ++placeRequestId.current; setSelected(false); setQuery(event.target.value); setSuggestions([]); setSearchedQuery(""); setLoading(false); onCoordinatesLoading?.(false); setError(""); onSelect(null); onCoordinates?.(null); setOpen(true); }} autoComplete="off" placeholder="Nhập địa chỉ để tìm và chọn gợi ý" className="h-11 w-full rounded border border-slate-300 bg-white pl-9 pr-10 font-normal outline-none focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce]" />
      {selected && <button type="button" aria-label="Tìm địa chỉ khác" onClick={() => { ++placeRequestId.current; setQuery(""); setSelected(false); setSuggestions([]); setLoading(false); onCoordinatesLoading?.(false); onSelect(null); onCoordinates?.(null); }} className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer text-xs font-semibold text-vnx-primary">Đổi</button>}
      {loading && <LoaderCircle className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-slate-400" />}
    </div>
    {open && !selected && query.trim().length >= 2 && <div className="absolute z-40 mt-1 max-h-64 w-full overflow-y-auto rounded-[2px] border border-slate-200 bg-white shadow-lg">
      {suggestions.map((item) => <button key={item.refId} type="button" onClick={() => void choose(item)} className="flex w-full cursor-pointer gap-2 border-b border-slate-100 px-3 py-2.5 text-left text-sm last:border-0 hover:bg-[#edf7dc]"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-vnx-primary" /><span>{item.display}</span></button>)}
      {!loading && !suggestions.length && searchedQuery === query.trim() && <p className="p-3 text-sm text-slate-500">{error || "Không tìm thấy địa chỉ phù hợp."}</p>}
    </div>}
    {error && <p role="status" className="mt-1 text-xs text-amber-700">{error}</p>}
    {selected && <div className="mt-2 rounded-[2px] border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800" role="status">Địa chỉ đã chọn. Vui lòng xác nhận địa chỉ hiển thị phía trên trước khi tiếp tục.</div>}
    {onManualEntry && <button type="button" onClick={() => { setOpen(false); onManualEntry(); }} className="mt-2 cursor-pointer text-xs font-semibold text-vnx-primary hover:underline">{selected ? "Chỉnh đơn vị hành chính thủ công" : "Không tìm thấy địa chỉ? Nhập thủ công"}</button>}
    <p className="mt-1 text-xs font-normal text-slate-500">Chọn gợi ý để điền địa chỉ giao hàng và vị trí trên bản đồ.</p>
  </div>;
}
