"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import Autoplay from "embla-carousel-autoplay";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious, type CarouselApi } from "@/components/ui/carousel";
import styles from "@/app/home.module.css";

const slides = [
  {
    image: "/images/pntech-tech-hero.png",
    imageAlt: "Màn hình, máy tính và thiết bị công nghệ trong không gian hiện đại",
    eyebrow: "MUA SẮM CÔNG NGHỆ DỄ HƠN",
    title: "Thiết bị tốt.",
    accent: "Đúng nhu cầu.",
    description: "Khám phá máy tính, linh kiện và phụ kiện được sắp xếp để bạn chọn nhanh, hiểu rõ.",
    primary: "Khám phá sản phẩm",
    primaryHref: "/san-pham/",
    secondary: "Tự xây dựng PC",
    secondaryHref: "/lap-rap-pc/",
    proof: ["Danh mục rõ ràng", "So sánh dễ dàng", "Tự chọn cấu hình"],
  },
  {
    image: "/images/pntech-workspace-hero.png",
    imageAlt: "Không gian làm việc gọn gàng với máy tính và thiết bị công nghệ",
    eyebrow: "CÔNG NGHỆ CHO KHÔNG GIAN CỦA BẠN",
    title: "Góc làm việc gọn,",
    accent: "ý tưởng rộng mở.",
    description: "Tìm thiết bị phù hợp cho học tập, công việc và những dự án bạn muốn bắt đầu.",
    primary: "Tìm thiết bị phù hợp",
    primaryHref: "/san-pham/",
    secondary: "Về PNTECH",
    secondaryHref: "/ve-chung-toi/",
    proof: ["Chọn theo nhu cầu", "Dễ đối chiếu", "Sẵn sàng nâng cấp"],
  },
  {
    image: "/images/pntech-pc-builder.png",
    imageAlt: "Bộ PC gaming và màn hình cao cấp trong không gian làm việc hiện đại",
    eyebrow: "PC BUILDER PNTECH",
    title: "Dựng PC chuẩn,",
    accent: "đúng chất riêng.",
    description: "Chọn linh kiện tương thích, cân đối ngân sách và tạo cấu hình theo cách của bạn.",
    primary: "Bắt đầu xây dựng",
    primaryHref: "/lap-rap-pc/",
    secondary: "Xem linh kiện",
    secondaryHref: "/san-pham/?category=linh-kien-may-tinh",
    proof: ["Chọn từng linh kiện", "Kiểm tra tương thích", "Lưu cấu hình"],
  },
];

export function HomeHeroSlider() {
  const [api, setApi] = useState<CarouselApi>();
  const [activeSlide, setActiveSlide] = useState(0);
  const autoplay = useMemo(() => Autoplay({ delay: 6000, stopOnInteraction: false, stopOnMouseEnter: true }), []);

  const updateSlide = useCallback((carousel: NonNullable<CarouselApi>) => {
    setActiveSlide(carousel.selectedScrollSnap());
  }, []);

  useEffect(() => {
    if (!api) return;
    updateSlide(api);
    api.on("select", updateSlide);
    api.on("reInit", updateSlide);
    return () => {
      api.off("select", updateSlide);
      api.off("reInit", updateSlide);
    };
  }, [api, updateSlide]);

  return (
    <section aria-label="Điểm nổi bật PNTECH" className={styles.heroWrap}>
      <Carousel aria-label="Banner nổi bật" className={styles.heroCarousel} opts={{ align: "start", loop: true }} plugins={[autoplay]} setApi={setApi}>
        <CarouselContent className={`${styles.heroTrack} ml-0`}>
          {slides.map((slide, index) => (
            <CarouselItem aria-label={`${index + 1} trên ${slides.length}`} className={`${styles.heroSlide} basis-full pl-0`} key={slide.eyebrow}>
              <div className={`${styles.hero} ${slide.image ? "" : styles.heroBuild}`}>
                {slide.image ? (
                  <Image
                    src={slide.image}
                    alt={slide.imageAlt}
                    fill
                    priority={index === 0}
                    sizes="(max-width: 767px) 100vw, 1320px"
                    className={`${styles.heroImage} ${index === 1 ? styles.heroWorkspaceImage : index === 2 ? styles.heroBuilderImage : ""}`}
                  />
                ) : null}
                <div className={styles.heroShade} />
                <div className={styles.heroContent}>
                  <p className={styles.heroEyebrow}><span />{slide.eyebrow}</p>
                  <h1 id={index === 0 ? "home-hero-title" : undefined}>{slide.title}<br /><em>{slide.accent}</em></h1>
                  <p className={styles.heroDescription}>{slide.description}</p>
                  <div className={styles.heroActions}>
                    <Link className={styles.primaryButton} href={slide.primaryHref}>{slide.primary}<ArrowRight size={17} aria-hidden="true" /></Link>
                    <Link className={styles.secondaryButton} href={slide.secondaryHref}>{slide.secondary}</Link>
                  </div>
                  <div className={styles.heroProof}>{slide.proof.map((item, proofIndex) => <span key={item}><b>0{proofIndex + 1}</b>{item}</span>)}</div>
                </div>
                <span className={styles.heroCorner}>PNTECH / TECH STORE</span>
              </div>
            </CarouselItem>
          ))}
        </CarouselContent>
        <CarouselPrevious aria-label="Banner trước" className={`${styles.heroArrow} left-3 md:left-5 hover:bg-[#131a15]/60 hover:text-white`} />
        <CarouselNext aria-label="Banner tiếp theo" className={`${styles.heroArrow} right-3 md:right-5 hover:bg-[#131a15]/60 hover:text-white`} />
        <div className={styles.heroDots} aria-label="Chọn banner">
          {slides.map((slide, index) => (
            <button
              key={slide.eyebrow}
              type="button"
              aria-label={`Hiện banner ${index + 1}`}
              aria-current={activeSlide === index ? "true" : undefined}
              onClick={() => api?.scrollTo(index)}
              className={`${styles.heroDot} ${activeSlide === index ? styles.heroDotActive : ""}`}
            />
          ))}
        </div>
      </Carousel>
    </section>
  );
}
