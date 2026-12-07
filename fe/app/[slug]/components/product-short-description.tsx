"use client";

import { useEffect, useRef, useState } from "react";

export function ProductShortDescription({ text }: { text: string }) {
  const descriptionRef = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [canExpand, setCanExpand] = useState(false);

  useEffect(() => {
    if (expanded) return;
    const element = descriptionRef.current;
    if (!element) return;

    const measure = () => setCanExpand(element.scrollHeight > element.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [expanded, text]);

  return (
    <div className="relative mt-2">
      <p
        ref={descriptionRef}
        id="product-short-description"
        className={`whitespace-pre-line text-sm leading-5 text-slate-600 sm:text-base sm:leading-6 lg:text-sm lg:leading-5 ${expanded ? "" : "line-clamp-5"}`}
      >
        {text}
      </p>
      {canExpand && !expanded && (
        <p
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 line-clamp-7 select-none whitespace-pre-line text-sm leading-5 text-slate-600 blur-[1px] sm:text-base sm:leading-6 lg:text-sm lg:leading-5"
          style={{
            clipPath: "inset(5lh 0 0 0)",
            maskImage: "linear-gradient(to bottom, transparent 5lh, black 5.5lh, transparent 7lh)",
          }}
        >
          {text}
        </p>
      )}
      {canExpand && (
        <>
          {!expanded && <div aria-hidden="true" className="h-[2lh]" />}
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls="product-short-description"
            onClick={() => setExpanded((value) => !value)}
            className="mt-1 cursor-pointer text-xs font-semibold text-vnx-primary hover:underline"
          >
            {expanded ? "Thu gọn" : "Xem thêm"}
          </button>
        </>
      )}
    </div>
  );
}
