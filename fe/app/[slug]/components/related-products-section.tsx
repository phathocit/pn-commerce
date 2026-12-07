"use client";

import { useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ApiProduct } from "@/lib/api/products";
import { RelatedProduct } from "./related-product";

interface RelatedProductsSectionProps {
  products: ApiProduct[];
  title?: string;
  compactTitle?: boolean;
}

export function RelatedProductsSection({ products, title = "Sản phẩm liên quan", compactTitle = false }: RelatedProductsSectionProps) {
  const carouselRef = useRef<HTMLDivElement>(null);

  if (!products || products.length === 0) return null;

  return (
    <section className="mt-12">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="h-6 w-1 shrink-0 bg-[#3f594a]" />
          <h2 className={`${compactTitle ? "text-lg" : "text-xl"} font-black uppercase text-[#202822] sm:text-2xl`}>
            {title}
          </h2>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            aria-label="Sản phẩm trước"
            className="grid h-9 w-9 place-items-center rounded-[2px] border border-slate-300 bg-white text-slate-700 transition-colors hover:border-[#3f594a] hover:text-[#3f594a]"
            onClick={() => carouselRef.current?.scrollBy({ left: -carouselRef.current.clientWidth, behavior: "smooth" })}
            type="button"
          >
            <ChevronLeft aria-hidden="true" className="h-5 w-5" />
          </button>
          <button
            aria-label="Sản phẩm tiếp theo"
            className="grid h-9 w-9 place-items-center rounded-[2px] border border-slate-300 bg-white text-slate-700 transition-colors hover:border-[#3f594a] hover:text-[#3f594a]"
            onClick={() => carouselRef.current?.scrollBy({ left: carouselRef.current.clientWidth, behavior: "smooth" })}
            type="button"
          >
            <ChevronRight aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>
      </div>
      <div ref={carouselRef} className="mt-6 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth pb-2 [scrollbar-width:none] sm:gap-4 [&::-webkit-scrollbar]:hidden">
        {products.map((item) => (
          <div key={item.id} className="w-[calc((100%-0.75rem)/2)] shrink-0 snap-start sm:w-[calc((100%-1rem)/2)] lg:w-[calc((100%-3rem)/4)] xl:w-[calc((100%-5rem)/6)]">
            <RelatedProduct product={item} />
          </div>
        ))}
      </div>
    </section>
  );
}
