type AdminResultSummaryProps = {
  count: number;
  itemLabel: string;
  loading: boolean;
  query?: string;
  detail?: { label: string; value: string };
};

export function AdminResultSummary({ count, itemLabel, loading, query, detail }: AdminResultSummaryProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-slate-500" aria-live="polite">
      <span>{loading ? "Đang tải kết quả…" : `${count} ${itemLabel} trên trang này`}</span>
      {query ? <><span aria-hidden="true">·</span><span>Từ khóa: <strong className="font-semibold text-slate-700">{query}</strong></span></> : null}
      {detail ? <><span aria-hidden="true">·</span><span>{detail.label}: <strong className="font-semibold text-slate-700">{detail.value}</strong></span></> : null}
    </div>
  );
}
