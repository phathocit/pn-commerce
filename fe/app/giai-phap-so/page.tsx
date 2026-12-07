import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import {
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  FileText,
  Headset,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

export const metadata: Metadata = {
  title: "PNTECH - Giải Pháp Số Cho Doanh Nghiệp",
  description:
    "Hệ sinh thái giải pháp số PNTECH bao gồm Hóa đơn điện tử và Chữ ký số Token – tối ưu vận hành, bảo mật tuyệt đối và tuân thủ pháp lý.",
  alternates: { canonical: "/giai-phap-so/" },
};

export default function DigitalSolutionsPage() {
  return (
    <main className="overflow-x-hidden bg-white">
      <div className="mx-auto max-w-[1440px] px-4 py-4 sm:px-6 sm:py-8 lg:px-8">
        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-2 text-xs text-slate-500 sm:text-sm"
        >
          <Link className="transition hover:text-vnx-primary" href="/">
            Trang chủ
          </Link>
          <span aria-hidden="true">/</span>
          <span className="font-bold text-slate-800">Giải pháp số</span>
        </nav>

        <div className="mt-4 sm:mt-8">
          <p className="text-xs font-bold uppercase tracking-wider text-vnx-primary sm:text-sm">
            Hệ sinh thái công nghệ số
          </p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl lg:text-4xl">
            Giải Pháp Số Hóa Doanh Nghiệp
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-600 sm:text-base lg:text-lg">
            Đồng hành cùng doanh nghiệp chuyển đổi số toàn diện với bộ đôi giải
            pháp trọng yếu: Hóa đơn điện tử hợp chuẩn và Chữ ký số Token bảo mật
            cao.
          </p>
        </div>

        {/* 2 Main Solution Cards */}
        <div className="mt-5 grid grid-cols-1 gap-4 sm:mt-10 sm:gap-8 lg:grid-cols-2">
          {/* Card 1: Chữ Ký Số Token */}
          <div className="group flex flex-col justify-between overflow-hidden rounded-[2px] border border-slate-200 bg-white p-3 sm:p-8 shadow-xs transition-all duration-300 hover:border-vnx-primary/40 hover:shadow-md">
            <div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-[2px] bg-blue-100/80 px-2.5 py-1 text-xs font-bold text-vnx-primary">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Xác thực điện tử
                </span>
                <span className="text-xs font-medium text-slate-400">
                  PNTECH Token
                </span>
              </div>

              <div className="mt-3 flex justify-center sm:mt-6">
                <div className="relative aspect-square w-full max-w-[160px] overflow-hidden rounded-[2px] border border-slate-100 bg-slate-50 shadow-inner sm:max-w-[280px]">
                  <Image
                    src="/service/cks.webp"
                    alt="Chữ Ký Số Token PNTECH Việt Nam"
                    fill
                    sizes="(max-width: 768px) 100vw, 300px"
                    className="object-contain p-2 transition-transform duration-500 group-hover:scale-105"
                  />
                </div>
              </div>

              <h2 className="mt-3 text-lg font-bold text-slate-900 group-hover:text-vnx-primary transition-colors sm:mt-6 sm:text-xl lg:text-2xl">
                Chữ Ký Số Token
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Giải pháp ký số bảo mật, phục vụ tốt cho các doanh nghiệp có lưu
                lượng ký số vừa phải, có giá trị tương đương chữ ký tay và con
                dấu doanh nghiệp.
              </p>

              <ul className="mt-3 space-y-1.5 text-sm text-slate-700 sm:mt-5 sm:space-y-2.5">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-vnx-primary mt-0.5" />
                  <span>
                    Giá trị tương đương chữ ký tay và con dấu doanh nghiệp
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-vnx-primary mt-0.5" />
                  <span>Bảo mật PKI tuyệt đối, lưu trữ lớn, tốc độ cao</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-vnx-primary mt-0.5" />
                  <span>Ký số Thuế, Hải quan, BHXH và hợp đồng điện tử</span>
                </li>
              </ul>
            </div>

            <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 sm:mt-8 sm:pt-5">
              <Link
                href="/giai-phap-so/chu-ky-so"
                className="inline-flex items-center gap-2 text-sm font-bold text-vnx-primary transition group-hover:translate-x-1"
              >
                Xem chi tiết giải pháp <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/tu-van?service=chu-ky-so-token"
                className="inline-flex h-9 items-center justify-center rounded-[2px] bg-vnx-primary px-4 text-xs font-bold text-white transition hover:bg-vnx-primary-hover shadow-xs"
              >
                Đăng ký ngay
              </Link>
            </div>
          </div>

          {/* Card 2: Hóa Đơn Điện Tử */}
          <div className="group flex flex-col justify-between overflow-hidden rounded-[2px] border border-slate-200 bg-white p-3 sm:p-8 shadow-xs transition-all duration-300 hover:border-vnx-primary/40 hover:shadow-md">
            <div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-[2px] bg-emerald-100/80 px-2.5 py-1 text-xs font-bold text-emerald-700">
                  <FileText className="h-3.5 w-3.5" />
                  Số hóa kế toán
                </span>
                <span className="text-xs font-medium text-slate-400">
                  Chuẩn TT 78 & NĐ 123
                </span>
              </div>

              <div className="mt-3 flex justify-center sm:mt-6">
                <div className="relative aspect-square w-full max-w-[160px] overflow-hidden rounded-[2px] border border-slate-100 bg-slate-50 shadow-inner sm:max-w-[280px]">
                  <Image
                    src="/service/hddt.jpg"
                    alt="Hóa Đơn Điện Tử PNTECH"
                    fill
                    sizes="(max-width: 768px) 100vw, 300px"
                    className="object-contain p-2 transition-transform duration-500 group-hover:scale-105"
                  />
                </div>
              </div>

              <h2 className="mt-3 text-lg font-bold text-slate-900 group-hover:text-vnx-primary transition-colors sm:mt-6 sm:text-xl lg:text-2xl">
                Hóa Đơn Điện Tử
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Giải pháp phát hành hóa đơn chuẩn pháp lý kết nối trực tiếp Tổng
                cục Thuế, khởi tạo nhanh trong 15 phút, lưu trữ an toàn đến 10
                năm.
              </p>

              <ul className="mt-3 space-y-1.5 text-sm text-slate-700 sm:mt-5 sm:space-y-2.5">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-vnx-primary mt-0.5" />
                  <span>
                    Tuân thủ Nghị định 123/2020/NĐ-CP & TT 78/2021/TT-BTC
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-vnx-primary mt-0.5" />
                  <span>Khởi tạo nhanh trong 15 phút, tra cứu tức thì</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-vnx-primary mt-0.5" />
                  <span>Mã hóa tiên tiến, lưu trữ điện tử an toàn 10 năm</span>
                </li>
              </ul>
            </div>

            <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 sm:mt-8 sm:pt-5">
              <Link
                href="/giai-phap-so/hoa-don-dien-tu"
                className="inline-flex items-center gap-2 text-sm font-bold text-vnx-primary transition group-hover:translate-x-1"
              >
                Xem chi tiết giải pháp <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/tu-van?service=hoa-don-dien-tu"
                className="inline-flex h-9 items-center justify-center rounded-[2px] bg-vnx-primary px-4 text-xs font-bold text-white transition hover:bg-vnx-primary-hover shadow-xs"
              >
                Đăng ký ngay
              </Link>
            </div>
          </div>
        </div>

        {/* 3 Core Highlights */}
        <div className="mt-12 grid grid-cols-1 gap-8 md:grid-cols-3">
          <div className="group flex flex-col items-center text-center rounded-[2px] border border-slate-200 bg-white p-6 sm:p-7 shadow-xs transition-all duration-300 hover:border-vnx-primary/40 hover:shadow-md">
            <div className="flex h-12 w-12 items-center justify-center rounded-[2px] bg-blue-50/80 border border-blue-100 text-vnx-primary transition-all duration-300 group-hover:bg-vnx-primary group-hover:text-white">
              <BadgeCheck className="h-6 w-6 stroke-[1.8]" />
            </div>
            <h3 className="mt-4 text-base font-bold text-slate-900 group-hover:text-vnx-primary transition-colors sm:text-lg">
              Hợp chuẩn 100% Pháp lý
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
              Đảm bảo tuân thủ nghiêm ngặt mọi quy chuẩn của Tổng cục Thuế và Bộ
              Thông tin & Truyền thông.
            </p>
          </div>

          <div className="group flex flex-col items-center text-center rounded-[2px] border border-slate-200 bg-white p-6 sm:p-7 shadow-xs transition-all duration-300 hover:border-vnx-primary/40 hover:shadow-md">
            <div className="flex h-12 w-12 items-center justify-center rounded-[2px] bg-blue-50/80 border border-blue-100 text-vnx-primary transition-all duration-300 group-hover:bg-vnx-primary group-hover:text-white">
              <Sparkles className="h-6 w-6 stroke-[1.8]" />
            </div>
            <h3 className="mt-4 text-base font-bold text-slate-900 group-hover:text-vnx-primary transition-colors sm:text-lg">
              Triển khai siêu tốc
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
              Kích hoạt dịch vụ và hỗ trợ cài đặt cấu hình hoàn tất chỉ trong 15
              phút, không gián đoạn công việc.
            </p>
          </div>

          <div className="group flex flex-col items-center text-center rounded-[2px] border border-slate-200 bg-white p-6 sm:p-7 shadow-xs transition-all duration-300 hover:border-vnx-primary/40 hover:shadow-md">
            <div className="flex h-12 w-12 items-center justify-center rounded-[2px] bg-blue-50/80 border border-blue-100 text-vnx-primary transition-all duration-300 group-hover:bg-vnx-primary group-hover:text-white">
              <Headset className="h-6 w-6 stroke-[1.8]" />
            </div>
            <h3 className="mt-4 text-base font-bold text-slate-900 group-hover:text-vnx-primary transition-colors sm:text-lg">
              Đồng hành 24/7
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
              Đội ngũ chuyên gia kỹ thuật PNTECH luôn sẵn sàng hỗ trợ trực
              tuyến qua hotline, Ultraview và Zalo.
            </p>
          </div>
        </div>

        {/* Bottom Contact Banner */}
        <div className="mt-12 rounded-[2px] bg-slate-50 p-8 border border-slate-200 text-center">
          <h2 className="text-xl font-bold text-slate-900 sm:text-2xl">
            Tư vấn giải pháp số hóa phù hợp cho doanh nghiệp bạn
          </h2>
          <p className="mt-2 text-sm text-slate-600 sm:text-base">
            Liên hệ ngay với chúng tôi để nhận báo giá ưu đãi và hướng dẫn triển
            khai nhanh nhất.
          </p>
        </div>
      </div>
    </main>
  );
}
