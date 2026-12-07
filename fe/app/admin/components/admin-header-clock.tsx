"use client";

import { useEffect, useState } from "react";
import { Clock3 } from "lucide-react";

const timeZone = "Asia/Ho_Chi_Minh";
const dateFormatter = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone,
});
const weekdayFormatter = new Intl.DateTimeFormat("vi-VN", { weekday: "long", timeZone });
const timeFormatter = new Intl.DateTimeFormat("vi-VN", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
  timeZone,
});

export function AdminHeaderClock() {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    const update = () => setNow(new Date());
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const date = now ? dateFormatter.format(now) : "--/--/----";
  const time = now ? timeFormatter.format(now) : "--:--:--";
  const fullDate = now ? `${weekdayFormatter.format(now)}, ${date}` : "Đồng hồ giờ Việt Nam";

  return (
    <time
      dateTime={now?.toISOString()}
      aria-label={`${fullDate}, ${time}`}
      title={`${fullDate} · ${time} (GMT+7)`}
      className="flex shrink-0 items-center gap-1.5 text-slate-600 sm:gap-2"
    >
      <Clock3 aria-hidden="true" className="h-4 w-4 text-vnx-primary" />
      <span className="flex flex-col leading-tight">
        <span className="text-xs font-medium tabular-nums text-slate-500 sm:text-xs">{date}</span>
        <span className="text-xs font-semibold tabular-nums text-slate-800 sm:text-sm">{time}</span>
      </span>
    </time>
  );
}
