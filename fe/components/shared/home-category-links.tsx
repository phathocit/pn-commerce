"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, ChevronLeft, ChevronRight, Cpu, Gamepad2, Headphones, Laptop, MemoryStick, Monitor, Mouse, Network, PanelsTopLeft, Printer, Router, ShieldCheck, TowerControl, type LucideIcon } from "lucide-react";
import type { NavigationCategory } from "@/lib/api/categories";
import { Carousel, CarouselContent, CarouselItem, type CarouselApi } from "@/components/ui/carousel";

const categoryIcons: Record<string, LucideIcon> = {
  laptop: Laptop,
  "pc-may-tinh-de-ban": TowerControl,
  "pc-gaming": Gamepad2,
  "man-hinh": Monitor,
  "linh-kien-may-tinh": Cpu,
  "thiet-bi-mang": Router,
  "phu-kien-may-tinh": Mouse,
  "ban-phim": PanelsTopLeft,
  "tai-nghe": Headphones,
  ram: MemoryStick,
  "may-in": Printer,
  "bo-luu-dien": ShieldCheck,
  "phu-kien-ket-noi": Network,
};

export function HomeCategoryLinks({ categories }: { categories: NavigationCategory[] }) {
  const [carouselApi, setCarouselApi] = useState<CarouselApi>();
  const visibleCategories = categories.filter((category) => category.parentId === null).slice(0, 8);
  const pcGamingCategory = categories.find((category) => category.slug === "pc-gaming");
  if (visibleCategories.length < 8 && pcGamingCategory && !visibleCategories.some((category) => category.id === pcGamingCategory.id)) {
    visibleCategories.push(pcGamingCategory);
  }

  if (visibleCategories.length === 0) {
    return <p className="mt-6 rounded border border-dashed border-[#dbe3d4] bg-[#f8fbf4] px-4 py-5 text-sm text-[#657066]">Danh mục đang được cập nhật. Bạn có thể xem toàn bộ sản phẩm tại đây.</p>;
  }

  return (
    <Carousel aria-label="Danh mục sản phẩm" opts={{ align: "start", loop: true }} setApi={setCarouselApi}>
        <CarouselContent className="-ml-2 py-1">
          {visibleCategories.map((category, index) => {
            const Icon = categoryIcons[category.slug] || [Laptop, TowerControl, Monitor, Cpu, Router, Mouse, Headphones, MemoryStick][index % 8];
            return (
              <CarouselItem className="basis-1/2 pl-2 sm:basis-1/3 lg:basis-1/4" key={category.id}>
                <Link
                  href={`/san-pham/?category=${encodeURIComponent(category.slug)}`}
                  className="group relative flex min-h-[136px] flex-col justify-between overflow-hidden rounded-[4px] border border-[#e2e8df] bg-white p-4 transition duration-150 hover:-translate-y-0.5 hover:border-[#a8e63b] hover:bg-[#f8fbf3] hover:shadow-[0_8px_24px_rgba(32,50,20,.08)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3f594a] sm:min-h-[154px] sm:p-5"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-[4px] bg-[#edf7dc] text-[#4b6c21] transition-colors group-hover:bg-[#a8e63b] group-hover:text-[#1a2418]">
                    <Icon size={20} aria-hidden="true" />
                  </span>
                  <span className="flex items-end justify-between gap-2">
                    <strong className="text-[13px] font-extrabold leading-5 text-[#202a22] sm:text-sm">{category.name}</strong>
                    <ArrowUpRight size={16} className="shrink-0 text-[#85917f] transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-[#557d1e]" aria-hidden="true" />
                  </span>
                </Link>
              </CarouselItem>
            );
          })}
        </CarouselContent>
        {visibleCategories.length > 1 && (
          <div className="mt-3 flex justify-end gap-2">
            <button type="button" aria-label="Danh mục trước" onClick={() => carouselApi?.scrollPrev()} className="grid size-9 cursor-pointer place-items-center rounded-[4px] border border-[#dbe3d4] bg-white text-[#3f594a] transition hover:border-[#3f594a] hover:bg-[#edf7dc] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3f594a]"><ChevronLeft size={18} aria-hidden="true" /></button>
            <button type="button" aria-label="Danh mục tiếp theo" onClick={() => carouselApi?.scrollNext()} className="grid size-9 cursor-pointer place-items-center rounded-[4px] border border-[#dbe3d4] bg-white text-[#3f594a] transition hover:border-[#3f594a] hover:bg-[#edf7dc] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3f594a]"><ChevronRight size={18} aria-hidden="true" /></button>
          </div>
        )}
    </Carousel>
  );
}
