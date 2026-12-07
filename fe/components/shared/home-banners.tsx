import Link from "next/link";
import { HeroSlider } from "./hero-slider";
import { HomeBannerVideo } from "./home-banner-video";

export function HomeBanners({
  hideVideoBanner = false,
  useSliderForVideo = false,
  variant = "home",
}: {
  hideVideoBanner?: boolean;
  useSliderForVideo?: boolean;
  variant?: "home" | "shop";
}) {
  return (
    <section
      id="top"
      className={`mx-auto w-full max-w-[1440px] pb-4 sm:px-6 sm:pt-4 lg:px-8 lg:grid lg:grid-cols-3 lg:gap-3.5 lg:h-[680px] ${variant === "home" ? "px-0 pt-0" : "px-4 pt-4"}`}
    >
      {/* Left side: Video/Slider + (Optionally) 2 Bottom Banners */}
      {!hideVideoBanner && (
        <div className={`flex min-h-0 flex-col gap-3.5 lg:col-span-2 lg:h-full ${variant === "home" ? "mb-0" : "mb-3.5 lg:mb-0"}`}>
          {/* Main Video or Slider */}
          <div className="relative w-full aspect-[16/9] lg:aspect-auto lg:flex-1 overflow-hidden rounded-none shadow-sm min-h-0 sm:rounded-[4px]">
            {useSliderForVideo ? (
              <HeroSlider />
            ) : (
              <Link
                href="/san-pham"
                className="group block relative w-full h-full"
              >
                <video
                  src="/gif/option_2.mp4"
                  autoPlay
                  loop
                  muted
                  playsInline
                  className="absolute inset-0 h-full w-full object-cover"
                />
              </Link>
            )}
          </div>

          {/* 2 Bottom Banners side by side (Only for home variant) */}
          {variant === "home" && (
            <div className="hidden w-full shrink-0 grid-cols-2 gap-3.5 lg:grid lg:h-[205px]">
              {/* Animated solution banner */}
              <Link
                href="/san-pham"
                className="group relative block w-full aspect-[2/1] sm:aspect-auto sm:h-full overflow-hidden rounded-[4px] shadow-sm"
              >
                <HomeBannerVideo
                  webmSrc="/video/home-solution.webm"
                  mp4Src="/video/home-solution.mp4"
                  poster="/video/home-solution.webp"
                />
                <span className="sr-only">Giải pháp công nghệ</span>
                <div className="absolute inset-0 bg-black/0 transition-colors duration-300 group-hover:bg-black/5" />
              </Link>

              {/* Animated product banner */}
              <Link
                href="/san-pham"
                className="group relative block w-full aspect-[2/1] sm:aspect-auto sm:h-full overflow-hidden rounded-[4px] shadow-sm"
              >
                <HomeBannerVideo
                  webmSrc="/video/banner-bn3.webm"
                  mp4Src="/video/banner-bn3.mp4"
                  poster="/video/banner-bn3.webp"
                />
                <span className="sr-only">Ưu đãi thiết bị gaming và PC</span>
                <div className="absolute inset-0 bg-black/0 transition-colors duration-300 group-hover:bg-black/5" />
              </Link>
            </div>
          )}
        </div>
      )}

      {/* Right side: 3 Banners (GIF, Banner 1, Banner 2) */}
      <div
        className={`${variant === "home" ? "hidden lg:flex" : "flex"} min-h-0 flex-col gap-3.5 lg:h-full ${hideVideoBanner ? "lg:col-span-3" : "lg:col-span-1"}`}
      >
        {/* GIF 2 (Only for home variant) */}
        {variant === "home" && (
          <Link
            href="/san-pham"
            className="group relative block w-full aspect-[2/1] sm:aspect-auto sm:h-full flex-1 overflow-hidden rounded-[4px] shadow-sm min-h-0"
          >
            <HomeBannerVideo
              webmSrc="/video/home-components-bf929be5f3ee.webm"
              mp4Src="/video/home-components-bedf6462de69.mp4"
              poster="/video/home-components-7786b0ff0c91.webp"
            />
            <span className="sr-only">Linh kiện hiệu năng</span>
            <div className="absolute inset-0 bg-black/0 transition-colors duration-300 group-hover:bg-black/5" />
          </Link>
        )}

        {/* Animated Banner 1 */}
        <Link
          href="/san-pham"
          className="group relative block w-full aspect-[2/1] sm:aspect-auto sm:h-full flex-1 overflow-hidden rounded-[4px] shadow-sm min-h-0"
        >
          <HomeBannerVideo
            webmSrc="/video/banner-bn01.webm"
            mp4Src="/video/banner-bn01.mp4"
            poster="/video/banner-bn01.webp"
          />
          <span className="sr-only">Linh kiện và phần cứng PC</span>
          <div className="absolute inset-0 bg-black/0 transition-colors duration-300 group-hover:bg-black/5" />
        </Link>

        {/* Animated Banner 2 */}
        <Link
          href="/san-pham"
          className="group relative block w-full aspect-[2/1] sm:aspect-auto sm:h-full flex-1 overflow-hidden rounded-[4px] shadow-sm min-h-0"
        >
          <HomeBannerVideo
            webmSrc="/video/banner-bn2.webm"
            mp4Src="/video/banner-bn2.mp4"
            poster="/video/banner-bn2.webp"
          />
          <span className="sr-only">Giải pháp máy chủ và bảo mật mạng</span>
          <div className="absolute inset-0 bg-black/0 transition-colors duration-300 group-hover:bg-black/5" />
        </Link>
      </div>
    </section>
  );
}
