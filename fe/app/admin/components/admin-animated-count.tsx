"use client";

import { useEffect, useRef, useState } from "react";

const formatter = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 });

export function AdminAnimatedCount({ value }: { value: number }) {
  const [current, setCurrent] = useState(0);
  const displayed = useRef(0);

  useEffect(() => {
    const start = displayed.current;
    const duration = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 1100;
    const startedAt = performance.now();
    let frame = 0;

    const animate = (now: number) => {
      const progress = duration === 0 ? 1 : Math.min(1, (now - startedAt) / duration);
      const eased =
        progress < 0.5
          ? 4 * progress * progress * progress
          : 1 - Math.pow(-2 * progress + 2, 3) / 2;
      const next = start + (value - start) * eased;
      displayed.current = next;
      setCurrent(next);

      if (progress < 1) frame = requestAnimationFrame(animate);
      else displayed.current = value;
    };

    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return <span aria-label={formatter.format(value)} aria-live="off">{formatter.format(Math.round(current))}</span>;
}
