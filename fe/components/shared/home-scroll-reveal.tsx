"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

export function HomeScrollReveal({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const main = ref.current;
    if (!main || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          (entry.target as HTMLElement).dataset.scrollReveal = "visible";
          observer.unobserve(entry.target);
        }
      },
      { threshold: 0.08 },
    );

    for (const child of Array.from(main.children)) {
      if (!(child instanceof HTMLElement) || child.tagName !== "SECTION") continue;
      if (child.getBoundingClientRect().top > window.innerHeight) {
        child.dataset.scrollReveal = "hidden";
      }
      observer.observe(child);
    }

    return () => observer.disconnect();
  }, []);

  return <main ref={ref} className="home-scroll-reveal overflow-x-clip">{children}</main>;
}
