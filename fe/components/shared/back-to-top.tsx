"use client";

import { useEffect, useState } from "react";
import { ArrowUp } from "lucide-react";

export function BackToTop() {
  const [visible, setVisible] = useState(false);
  const [launching, setLaunching] = useState(false);

  useEffect(() => {
    const updateVisibility = () => {
      const shouldBeVisible = window.scrollY > 480;
      setVisible(shouldBeVisible);
    };
    updateVisibility();
    window.addEventListener("scroll", updateVisibility, { passive: true });
    return () => window.removeEventListener("scroll", updateVisibility);
  }, []);

  return (
    <button
      aria-label="Quay lại đầu trang"
      disabled={launching}
      className={`fixed bottom-4 right-4 z-50 grid h-9 w-9 cursor-pointer place-items-center rounded-[2px] bg-vnx-primary text-white shadow-[0_12px_30px_rgba(63,89,74,0.35)] transition duration-300 hover:-translate-y-1 hover:bg-vnx-primary-hover focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#a8b7a1] sm:bottom-5 sm:right-5 sm:h-11 sm:w-11 ${launching ? "pointer-events-none back-to-top-launch" : visible ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-4 opacity-0"}`}
      onAnimationEnd={() => setLaunching(false)}
      onClick={() => {
        const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        setLaunching(true);
        window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
      }}
      type="button"
    >
      <ArrowUp className="h-4 w-4 sm:h-5 sm:w-5" />
    </button>
  );
}
