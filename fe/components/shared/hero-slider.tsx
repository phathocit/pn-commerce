import Image from "next/image";
import Link from "next/link";

export function HeroSlider() {
  return (
    <section
      aria-labelledby="home-hero-title"
      className="relative isolate h-full min-h-[230px] overflow-hidden bg-[#eaf3ff] sm:min-h-[320px] lg:min-h-0"
    >
      <Image
        alt="Máy tính, thiết bị mạng và giải pháp công nghệ dành cho doanh nghiệp"
        className="object-cover object-[62%_center] lg:object-center"
        fill
        priority
        sizes="(max-width: 639px) 100vw, (max-width: 1023px) calc(100vw - 48px), (max-width: 1440px) calc(66.7vw - 52px), 912px"
        src="/images/sp2.png"
      />
      <div className="absolute inset-0 z-0 bg-gradient-to-r from-white via-white/95 to-white/10 sm:via-white/90 lg:via-white/85" />
      <div className="relative z-10 flex h-full min-h-[230px] items-center px-5 py-6 sm:min-h-[320px] sm:px-10 lg:min-h-0 lg:px-12">
        <div className="max-w-[68%] sm:max-w-[58%] lg:max-w-[56%]">
          <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-blue-700 sm:text-xs">
            PNTECH · Giải pháp công nghệ
          </p>
          <h1
            id="home-hero-title"
            className="mt-2 text-[23px] font-extrabold leading-[1.08] tracking-[-0.04em] text-slate-950 sm:mt-3 sm:text-4xl lg:text-[44px]"
          >
            Công nghệ đúng nhu cầu. Vận hành an tâm.
          </h1>
          <p className="mt-2 max-w-lg text-[11px] leading-4 text-slate-700 sm:mt-4 sm:text-sm sm:leading-6 lg:text-base">
            Máy tính, máy chủ, thiết bị mạng và phần mềm bản quyền cho cá nhân, tổ chức và doanh nghiệp.
          </p>
          <Link
            className="mt-3 inline-flex h-8 items-center rounded-md bg-blue-700 px-3 text-[11px] font-bold text-white shadow-sm transition hover:bg-vnx-primary-hover sm:mt-6 sm:h-11 sm:px-5 sm:text-sm"
            href="/san-pham"
          >
            Khám phá sản phẩm <span aria-hidden="true" className="ml-2">→</span>
          </Link>
        </div>
      </div>
    </section>
  );
}
