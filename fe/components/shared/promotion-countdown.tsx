"use client";

import { useEffect, useRef, useState } from "react";
import { Clock3 } from "lucide-react";

export function PromotionCountdown({ endsAt, compact = false, onExpire }: { endsAt?: string | null; compact?: boolean; onExpire?: () => void }) {
  const [now, setNow] = useState<number | null>(null);
  const onExpireRef = useRef(onExpire);
  useEffect(() => { onExpireRef.current = onExpire; }, [onExpire]);
  useEffect(() => {
    if (!endsAt) { setNow(null); return; }
    const end = new Date(endsAt).getTime();
    let expired = false;
    let timer = 0;
    const update = () => {
      const current = Date.now();
      setNow(current);
      if (!expired && current >= end) {
        expired = true;
        window.clearInterval(timer);
        onExpireRef.current?.();
      }
    };
    timer = window.setInterval(update, 1000);
    update();
    return () => window.clearInterval(timer);
  }, [endsAt]);
  if (!endsAt || now == null) return null;
  const seconds = Math.max(0, Math.floor((new Date(endsAt).getTime() - now) / 1000));
  if (seconds <= 0) return null;
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = seconds % 60;
  const clock = `${days ? `${days} ngày ` : ""}${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
  return compact ? (
    <span className="inline-flex w-fit items-center gap-1.5 rounded-[2px] border border-rose-200 bg-rose-50 px-2 py-1 text-rose-800" role="timer" aria-live="off" aria-label={`Khuyến mãi kết thúc sau ${clock}`}>
      <Clock3 className="h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
      <span className="text-xs font-black tabular-nums tracking-wide">{clock}</span>
    </span>
  ) : (
    <span className="inline-flex w-fit items-center gap-2 rounded-[3px] border border-rose-200 border-l-4 border-l-rose-500 bg-rose-50 px-3 py-2 text-rose-800" role="timer" aria-live="off" aria-label={`Khuyến mãi kết thúc sau ${clock}`}>
      <Clock3 className="h-5 w-5 shrink-0 text-rose-600" aria-hidden="true" />
      <span className="text-xs font-bold uppercase tracking-wide">Ưu đãi kết thúc sau</span>
      <span className="text-lg font-black tabular-nums tracking-wider">{clock}</span>
    </span>
  );
}
