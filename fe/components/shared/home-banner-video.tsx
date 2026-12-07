"use client";

import { useEffect, useRef, useState } from "react";

type HomeBannerVideoProps = {
  webmSrc: string;
  mp4Src: string;
  poster: string;
};

export function HomeBannerVideo({
  webmSrc,
  mp4Src,
  poster,
}: HomeBannerVideoProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [inViewport, setInViewport] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updatePreference = () => setPrefersReducedMotion(media.matches);
    updatePreference();
    media.addEventListener("change", updatePreference);
    return () => media.removeEventListener("change", updatePreference);
  }, []);

  useEffect(() => {
    if (inViewport) return;
    const video = videoRef.current;
    if (!video) return;

    if (typeof IntersectionObserver === "undefined") {
      const timer = window.setTimeout(() => setInViewport(true), 0);
      return () => window.clearTimeout(timer);
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInViewport(true);
          observer.disconnect();
        }
      },
      { threshold: 0.01 },
    );
    observer.observe(video);
    return () => observer.disconnect();
  }, [inViewport]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (prefersReducedMotion || !inViewport) {
      video.pause();
      return;
    }
    void video.play().catch(() => undefined);
  }, [inViewport, prefersReducedMotion]);

  const shouldLoadVideo = inViewport && !prefersReducedMotion;

  return (
    <video
      ref={videoRef}
      autoPlay={shouldLoadVideo}
      muted
      loop
      playsInline
      preload="none"
      poster={poster}
      aria-hidden="true"
      tabIndex={-1}
      className="absolute inset-0 h-full w-full object-cover"
    >
      {shouldLoadVideo && (
        <>
          <source src={webmSrc} type="video/webm" />
          <source src={mp4Src} type="video/mp4" />
        </>
      )}
    </video>
  );
}
