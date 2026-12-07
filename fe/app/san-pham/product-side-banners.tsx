"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import styles from "./product-side-banners.module.css";

const banners = [
  {
    poster: "/images/product-side-christmas-pc-red.png",
    alt: "PC gaming trong không gian Giáng sinh PNTECH",
    eyebrow: "PNTECH · MÙA LỄ 2026",
    title: "Nâng cấp góc máy",
    description: "Đón mùa mới với hiệu năng mới",
    side: "left",
  },
  {
    poster: "/images/product-side-christmas-gifts-red.png",
    alt: "Laptop và phụ kiện công nghệ làm quà Giáng sinh",
    eyebrow: "MÙA QUÀ CÔNG NGHỆ",
    title: "Trao gửi trải nghiệm",
    description: "Chọn món quà cho mùa sum vầy",
    side: "right",
  },
] as const;

function ProductSideBanner({ banner }: { banner: (typeof banners)[number] }) {
  const bannerRef = useRef<HTMLAnchorElement>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(true);
  const shouldAnimate = isVisible && !reducedMotion;

  useEffect(() => {
    const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updateMotionPreference = () => setReducedMotion(motionPreference.matches);
    updateMotionPreference();
    motionPreference.addEventListener("change", updateMotionPreference);

    const element = bannerRef.current;
    if (!element || !("IntersectionObserver" in window)) {
      setIsVisible(true);
      return () => motionPreference.removeEventListener("change", updateMotionPreference);
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "120px" },
    );
    observer.observe(element);

    return () => {
      observer.disconnect();
      motionPreference.removeEventListener("change", updateMotionPreference);
    };
  }, []);

  return (
    <a
      ref={bannerRef}
      href="#product-catalog"
      aria-label={banner.alt}
      className={styles.banner}
    >
      <Image
        src={banner.poster}
        alt=""
        fill
        sizes="(min-width: 1780px) 230px, (min-width: 1280px) 13vw, 0px"
        loading="lazy"
        className={`${styles.art} ${shouldAnimate ? styles.artAnimated : ""}`}
      />
      <span aria-hidden="true" className={`${styles.snow} ${shouldAnimate ? styles.snowAnimated : ""}`} />
      <span aria-hidden="true" className={`${styles.twinkle} ${shouldAnimate ? styles.twinkleAnimated : ""}`} />
      <span aria-hidden="true" className={styles.shade} />
      <span className={styles.content}>
        <span className={styles.headingGroup}>
          <span className={styles.eyebrow}>{banner.eyebrow}</span>
          <span className={styles.title}>{banner.title}</span>
          <span className={styles.description}>{banner.description}</span>
        </span>
      </span>
    </a>
  );
}

export function ProductSideBanners() {
  return (
    <div className={styles.rails}>
      <div className={styles.sticky}>
        {banners.map((banner) => (
          <div
            key={banner.poster}
            className={`${styles.rail} ${banner.side === "left" ? styles.left : styles.right}`}
          >
            <ProductSideBanner banner={banner} />
          </div>
        ))}
      </div>
    </div>
  );
}
