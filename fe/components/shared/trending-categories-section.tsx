"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import Autoplay from "embla-carousel-autoplay";
import { ChevronDown, ChevronUp, FolderTree } from "lucide-react";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "@/components/ui/carousel";

export type Category = {
  name: string;
  slug?: string;
  href: string;
  image?: string | null;
  alt?: string | null;
};

export const DEFAULT_PRODUCT_CATEGORIES: Category[] = [
  { name: "Laptop", slug: "laptop", href: "/san-pham?category=laptop", image: null },
  { name: "Máy tính để bàn (PC)", slug: "pc", href: "/san-pham?category=pc", image: null },
  { name: "Màn hình máy tính", slug: "monitor", href: "/san-pham?category=monitor", image: null },
  { name: "Thiết bị mạng", slug: "networking", href: "/san-pham?category=networking", image: null },
  { name: "Card màn hình", slug: "vga", href: "/san-pham?category=vga", image: null },
  { name: "Vi xử lý (CPU)", slug: "cpu", href: "/san-pham?category=cpu", image: null },
  { name: "Bo mạch chủ (Mainboard)", slug: "mainboard", href: "/san-pham?category=mainboard", image: null },
  { name: "Bộ nhớ RAM", slug: "ram", href: "/san-pham?category=ram", image: null },
  { name: "Ổ cứng lưu trữ", slug: "ssd", href: "/san-pham?category=ssd", image: null },
  { name: "Nguồn máy tính (PSU)", slug: "psu", href: "/san-pham?category=psu", image: null },
  { name: "Tản nhiệt", slug: "cooling", href: "/san-pham?category=cooling", image: null },
  { name: "Bàn phím", slug: "keyboard", href: "/san-pham?category=keyboard", image: null },
  { name: "Chuột máy tính", slug: "mouse", href: "/san-pham?category=mouse", image: null },
  { name: "Tai nghe", slug: "headset", href: "/san-pham?category=headset", image: null },
  { name: "Camera & Webcam", slug: "webcam", href: "/san-pham?category=webcam", image: null },
  { name: "Thiết bị văn phòng", slug: "printer", href: "/san-pham?category=printer", image: null },
];

type TrendingCategoriesSectionProps = {
  categories?: Category[];
  showViewAll?: boolean;
};

export function TrendingCategoriesSection({
  categories = DEFAULT_PRODUCT_CATEGORIES,
  showViewAll = false,
}: TrendingCategoriesSectionProps) {
  const router = useRouter();
  const [isExpanded, setIsExpanded] = useState(false);

  const handleCategoryClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    category: Category,
  ) => {
    const slug =
      category.slug ||
      category.href.split("category=")[1]?.split("#")[0]?.split("&")[0];

    if (
      typeof window !== "undefined" &&
      window.location.pathname === "/san-pham" &&
      slug
    ) {
      e.preventDefault();
      const nextParams = new URLSearchParams(window.location.search);
      nextParams.set("category", slug);
      nextParams.delete("page"); // Reset page to 1
      nextParams.delete("productType"); // Remove productType not matching new category
      // Remove any spec_* filters
      Array.from(nextParams.keys()).forEach((k) => {
        if (k.startsWith("spec_")) {
          nextParams.delete(k);
        }
      });

      const queryString = nextParams.toString();
      const targetUrl = `${window.location.pathname}?${queryString}#product-catalog`;
      router.push(targetUrl, { scroll: false });

      // Smooth scroll to catalog section
      const catalogEl =
        document.getElementById("product-catalog") ||
        document.getElementById("catalog");
      if (catalogEl) {
        catalogEl.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
  };

  return (
    <section className="py-2 lg:py-3 bg-transparent">
      <div className="mx-auto max-w-[1440px]">
        {/* Container với phông nền Gradient Sáng nhẹ */}
        <div className="rounded-xl p-3 sm:p-4 lg:p-6 shadow-xs transition-all duration-300 hover:shadow-sm bg-gradient-to-br from-indigo-50/70 via-white to-cyan-50/70 border border-slate-200/80">
          <div className="flex items-center justify-between gap-3 px-2 py-1">
            <h2 className="text-sm font-bold text-slate-800 sm:text-base">
              Danh mục nổi bật
            </h2>
            <button
              type="button"
              aria-expanded={isExpanded}
              onClick={() => setIsExpanded((expanded) => !expanded)}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-semibold text-vnx-primary transition hover:bg-[#edf7dc] sm:text-sm"
            >
              {isExpanded ? "Thu gọn" : "Xem danh mục"}
              {isExpanded ? (
                <ChevronUp aria-hidden="true" className="h-4 w-4" />
              ) : (
                <ChevronDown aria-hidden="true" className="h-4 w-4" />
              )}
            </button>
          </div>
          {/* Carousel chứa các danh mục (2 Hàng) */}
          {isExpanded && (
          <div className="min-w-0 relative">
            <Carousel
              opts={{
                align: "start",
                loop: true,
              }}
              plugins={[
                Autoplay({
                  delay: 2800,
                  stopOnInteraction: false,
                  stopOnMouseEnter: true,
                }),
              ]}
              className="w-full"
            >
              <div className="flex items-center justify-end px-2 pb-5 pt-1">
                <div className="flex items-center gap-2">
                  {showViewAll && (
                    <Link
                      className="group mr-1 text-xs sm:text-sm font-bold flex items-center gap-1 rounded-[2px] border border-slate-700/20 bg-white/80 px-4 py-1.5 transition-all duration-300 hover:border-vnx-primary hover:bg-vnx-primary hover:text-white text-slate-700 shadow-xs"
                      href="/san-pham"
                    >
                      Xem tất cả
                      <span className="text-base leading-none transition-transform duration-300 group-hover:translate-x-1">
                        &rsaquo;
                      </span>
                    </Link>
                  )}
                  <CarouselPrevious aria-label="Danh mục trước" title="Danh mục trước" className="static left-auto top-auto size-9 translate-y-0 rounded-[2px] border-slate-300 bg-white text-slate-700 shadow-sm hover:bg-vnx-primary hover:text-white" />
                  <CarouselNext aria-label="Danh mục tiếp theo" title="Danh mục tiếp theo" className="static right-auto top-auto size-9 translate-y-0 rounded-[2px] border-slate-300 bg-white text-slate-700 shadow-sm hover:bg-vnx-primary hover:text-white" />
                </div>
              </div>
              <CarouselContent className="-ml-2 sm:-ml-3 py-2">
                {Array.from({ length: Math.ceil(categories.length / 2) }).map((_, idx) => {
                  const chunk = categories.slice(idx * 2, idx * 2 + 2);
                  return (
                    <CarouselItem
                      key={idx}
                      className="pl-2 sm:pl-3 basis-1/2 sm:basis-1/3 md:basis-1/4 lg:basis-1/6 xl:basis-1/8"
                    >
                      <div className="flex flex-col gap-2.5 sm:gap-3 h-full">
                        {chunk.map((category, categoryIndex) => (
                          <Link
                            key={category.name}
                            className="group flex flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white transition-all duration-300 hover:-translate-y-1 hover:border-vnx-primary hover:shadow-[0_8px_25px_rgba(63,89,74,0.12)] cursor-pointer"
                            href={category.href}
                            onClick={(e) => handleCategoryClick(e, category)}
                          >
                            {/* Box Hình Ảnh */}
                            <div className="relative flex aspect-square w-full items-center justify-center bg-slate-50/70 p-3 transition-colors duration-300 group-hover:bg-[#edf7dc]/40">
                              <div className="relative h-full w-full flex items-center justify-center">
                                {category.image ? (
                                  <Image
                                    alt={category.alt || category.name}
                                    className="object-contain transition-transform duration-500 group-hover:scale-110"
                                    fill
                                    fetchPriority={idx === 0 && categoryIndex === 0 ? "high" : "auto"}
                                    loading={idx === 0 && categoryIndex === 0 ? "eager" : "lazy"}
                                    sizes="(max-width: 640px) 50vw, (max-width: 1024px) 25vw, 12vw"
                                    src={category.image}
                                  />
                                ) : (
                                  /* Neutral fallback placeholder */
                                  <div className="flex flex-col items-center justify-center text-slate-300 group-hover:text-vnx-primary transition-colors">
                                    <FolderTree className="h-8 w-8 sm:h-10 sm:w-10 stroke-[1.5]" />
                                  </div>
                                )}
                              </div>
                            </div>
                            {/* Box Chữ */}
                            <div className="flex flex-1 flex-col justify-center border-t border-slate-100 p-2 text-center">
                              <h3 className="text-xs sm:text-xs font-bold leading-snug text-slate-700 transition-colors group-hover:text-vnx-primary line-clamp-2">
                                {category.name}
                              </h3>
                            </div>
                          </Link>
                        ))}
                      </div>
                    </CarouselItem>
                  );
                })}
              </CarouselContent>
            </Carousel>
          </div>
          )}
        </div>
      </div>
    </section>
  );
}
