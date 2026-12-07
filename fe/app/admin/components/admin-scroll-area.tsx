"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

export function AdminScrollArea({ children, className = "" }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [hasMoreBelow, setHasMoreBelow] = useState(false);
  const update = useCallback(() => {
    const element = ref.current;
    if (!element) return;
    setHasMoreBelow(element.scrollHeight > element.clientHeight + 4 && element.scrollTop + element.clientHeight < element.scrollHeight - 4);
  }, []);

  useEffect(() => {
    update();
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    if (element.firstElementChild) observer.observe(element.firstElementChild);
    return () => observer.disconnect();
  }, [update, children]);

  return <div className="relative min-h-0 flex-1 overflow-hidden">
    <div ref={ref} onScroll={update} className={`h-full overflow-auto ${className}`}>{children}</div>
    {hasMoreBelow && <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 flex h-10 items-end justify-center bg-gradient-to-t from-white via-white/90 to-transparent pb-1.5 text-xs font-medium text-slate-500"><span className="inline-flex items-center gap-1"><ChevronDown className="h-3.5 w-3.5"/>Cuộn để xem thêm</span></div>}
  </div>;
}
