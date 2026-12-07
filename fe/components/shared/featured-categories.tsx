"use client";

import Link from "next/link";
import Image from "next/image";
import { ArrowRight } from "lucide-react";
import Autoplay from "embla-carousel-autoplay";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "@/components/ui/carousel";
import { SectionHeading } from "@/components/shared/section-heading";

import { useEffect, useRef, useState } from "react";

const categories = [
  {
    name: "Máy Chủ, Mạng & Tường Lửa",
    note: "Hạ tầng ổn định cho doanh nghiệp",
    image: "/cate_new/nw.png",
    alt: "Hệ thống máy chủ và thiết bị mạng doanh nghiệp",
  },
  {
    name: "Thiết Bị Phần Cứng",
    note: "Linh kiện, phụ kiện và thiết bị ngoại vi",
    image: "/cate_new/phancung.png",
    alt: "Bo mạch chủ và linh kiện máy tính để bàn",
    featured: true,
  },
  {
    name: "Máy Tính & Thiết Bị CNTT",
    note: "Laptop, máy bộ và thiết bị làm việc",
    image: "/cate_new/thietbi.png",
    alt: "Laptop và thiết bị IT trong góc làm việc hiện đại",
    featured: true,
  },
  {
    name: "Phần Mềm Giám Sát",
    note: "Quan sát hệ thống theo thời gian thực",
    image: "/cate_new/giamsat.png",
    alt: "Phòng điều khiển với nhiều màn hình giám sát",
  },
  {
    name: "Phần Mềm Quản Lý",
    note: "Số hóa quy trình vận hành",
    image: "/cate_new/quanli.png",
    alt: "Không gian làm việc số với máy tính và laptop",
  },
  {
    name: "Dịch Vụ Lưu Trữ",
    note: "Cloud, backup và bảo vệ dữ liệu",
    image: "/cate_new/cloud.png",
    alt: "Dãy tủ máy chủ trong trung tâm dữ liệu đám mây",
  },
  {
    name: "Bản Quyền Phần Mềm",
    note: "Bảo mật và tuân thủ tiêu chuẩn",
    image: "/cate_new/giaiphap.png",
    alt: "Bản quyền phần mềm chính hãng",
  },
  {
    name: "Hóa Đơn Điện Tử",
    note: "Giải pháp nhanh chóng, an toàn",
    image: "/cate_new/hoadon.png",
    alt: "Phần mềm hóa đơn điện tử",
  },
];

type FeaturedCategory = (typeof categories)[number];

function DepthCard({ category }: { category: FeaturedCategory }) {
  const ref = useRef<HTMLAnchorElement>(null);
  const [isFullyVisible, setIsFullyVisible] = useState(false);

  useEffect(() => {
    if (!ref.current) return;
    
    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsFullyVisible(entry.intersectionRatio > 0.85);
      },
      { threshold: [0.85] }
    );
    
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  return (
    <Link
      ref={ref}
      href="/san-pham"
      className={`group block w-full overflow-hidden rounded-[8px] border border-slate-200 transition-all duration-[600ms] ease-[cubic-bezier(0.25,1,0.5,1)] relative ${
        isFullyVisible
          ? "scale-100 opacity-100 shadow-sm hover:shadow-[0_20px_40px_rgba(63,89,74,0.15)] hover:-translate-y-2 hover:border-vnx-primary/40 z-10"
          : category.featured
            ? "scale-100 opacity-100 shadow-none z-0"
            : "scale-90 opacity-40 blur-[1px] -rotate-y-6 brightness-75 shadow-none z-0"
      }`}
    >
      <div className="relative w-full aspect-[3/2] overflow-hidden bg-slate-900">
        <Image
          alt={category.alt}
          src={category.image}
          fill
          sizes="(max-width: 639px) calc(75vw - 24px), (max-width: 767px) calc(75vw - 36px), (max-width: 1023px) 45vw, (max-width: 1279px) 33vw, (max-width: 1440px) 25vw, 344px"
          className="object-cover transition-transform duration-700 ease-out group-hover:scale-110 group-hover:rotate-1"
        />
        
        {/* Lớp Overlay Gradient: tối dần từ dưới lên để nổi bật chữ */}
        <div className={`absolute inset-0 bg-gradient-to-t from-vnx-navy via-vnx-navy/60 to-transparent transition-all duration-500 backdrop-blur-[2px] ${isFullyVisible ? 'opacity-0 group-hover:opacity-100' : 'opacity-20'}`}></div>

        {/* Nội dung (Cascading Staggered Reveal) */}
        <div className="absolute inset-0 p-5 flex flex-col justify-end pointer-events-none overflow-hidden">
          <h3 className="text-lg font-bold text-white line-clamp-2 translate-y-8 opacity-0 transition-all duration-500 ease-out delay-75 group-hover:translate-y-0 group-hover:opacity-100">
            {category.name}
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-blue-100 line-clamp-2 translate-y-8 opacity-0 transition-all duration-500 ease-out delay-150 group-hover:translate-y-0 group-hover:opacity-100">
            {category.note}
          </p>
          <div className="mt-5 pointer-events-auto translate-y-8 opacity-0 transition-all duration-500 ease-out delay-200 group-hover:translate-y-0 group-hover:opacity-100">
            <span className="inline-flex h-9 items-center justify-center rounded-[2px] bg-vnx-primary px-5 text-xs font-bold text-white shadow-[0_4px_15px_rgba(63,89,74,0.4)] transition-all hover:bg-vnx-primary-hover">
              Xem chi tiết
              <ArrowRight className="ml-2 h-4 w-4 transition-transform group-hover:translate-x-1" />
            </span>
          </div>
        </div>
      </div>
    </Link>
  );
}

export function FeaturedCategories() {
  return (
    <section id="categories" className="bg-slate-50 py-12 lg:py-16 overflow-hidden">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8">
        <SectionHeading title="Danh mục nổi bật" />
        
        <div className="mt-10 relative">
          <Carousel
            opts={{
              align: "center",
              loop: true,
            }}
            plugins={[
              Autoplay({
                delay: 3500,
                stopOnInteraction: false,
                stopOnMouseEnter: true,
              }),
            ]}
            className="w-full [perspective:1000px]"
          >
            <CarouselContent className="-ml-4 sm:-ml-5 py-4">
              {categories.map((category) => (
                <CarouselItem
                  key={category.name}
                  className="pl-4 sm:pl-5 basis-[75%] md:basis-[45%] lg:basis-[33.33%] xl:basis-1/4 flex items-center"
                >
                  <DepthCard category={category} />
                </CarouselItem>
              ))}
            </CarouselContent>

            {/* Navigation Buttons */}
            <div className="hidden sm:block">
              <CarouselPrevious className="absolute left-2 xl:-left-6 top-1/2 -translate-y-1/2 flex h-12 w-12 items-center justify-center rounded-[2px] bg-white/90 text-vnx-navy shadow-lg backdrop-blur hover:bg-vnx-primary hover:text-white transition-all border-none z-20" />
              <CarouselNext className="absolute right-2 xl:-right-6 top-1/2 -translate-y-1/2 flex h-12 w-12 items-center justify-center rounded-[2px] bg-white/90 text-vnx-navy shadow-lg backdrop-blur hover:bg-vnx-primary hover:text-white transition-all border-none z-20" />
            </div>
          </Carousel>
        </div>
      </div>
    </section>
  );
}
