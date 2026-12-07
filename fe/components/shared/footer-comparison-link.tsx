"use client";

import { ArrowLeftRight } from "lucide-react";

export function FooterComparisonLink() {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event("vnx-open-product-comparison"))}
      className="group/link inline-flex cursor-pointer items-center gap-2 text-left transition-colors hover:text-[#557d1e]"
    >
      <ArrowLeftRight className="h-4 w-4 text-[#788574] transition-colors group-hover/link:text-[#557d1e]" aria-hidden="true" />
      <span>So sánh sản phẩm</span>
      <span aria-hidden="true" className="text-xs opacity-0 transition-all group-hover/link:translate-x-0.5 group-hover/link:opacity-100">→</span>
    </button>
  );
}
