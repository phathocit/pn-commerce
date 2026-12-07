import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import {
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  Headset,
  ShieldCheck,
} from "lucide-react";

export const metadata: Metadata = {
  title: "PNTECH - Chữ Ký Số Token Doanh Nghiệp",
  description:
    "Chữ Ký Số Token PNTECH Việt Nam – giải pháp ký số bảo mật, tốc độ xử lý cao, hợp chuẩn pháp lý tương đương con dấu doanh nghiệp, hỗ trợ 24/7.",
  alternates: { canonical: "/giai-phap-so/chu-ky-so/" },
};

export default function DigitalSignaturePage() {
  return (
    <main className="overflow-x-hidden bg-white">
      <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8">
        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-2 text-xs text-slate-500 sm:text-sm"
        >
          <Link className="transition hover:text-vnx-primary" href="/">
            Trang chủ
          </Link>
          <span aria-hidden="true">/</span>
          <Link
            className="transition hover:text-vnx-primary"
            href="/giai-phap-so"
          >
            Giải pháp số
          </Link>
          <span aria-hidden="true">/</span>
          <span className="font-bold text-slate-800">Chữ ký số</span>
        </nav>

        <div className="mt-8">
          <p className="text-xs font-bold uppercase tracking-wider text-vnx-primary sm:text-sm">
            Giải pháp xác thực điện tử
          </p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl lg:text-4xl">
            Chữ Ký Số Doanh Nghiệp
          </h1>
        </div>

        {/* Section Chữ Ký Số Token */}
        <section className="mt-8 overflow-hidden rounded-[2px] border border-slate-200 bg-gradient-to-br from-slate-50 via-white to-blue-50/40 p-6 sm:p-8 lg:p-10 shadow-xs">
          <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-2 lg:gap-12">
            <div className="order-2 lg:order-1">
              <span className="inline-flex items-center gap-1.5 rounded-[2px] bg-blue-100/80 px-2.5 py-1 text-xs font-bold text-vnx-primary">
                Dịch vụ chuyên nghiệp
              </span>
              <h2 className="mt-3 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl lg:text-3xl">
                Chữ Ký Số Token – PNTECH Việt Nam
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-slate-600 sm:text-base lg:text-lg">
                Giải pháp chứng thực điện tử bảo mật, tiện lợi và đúng chuẩn
                pháp lý cho mọi giao dịch số của doanh nghiệp.
              </p>

              <ul className="mt-6 space-y-3.5 text-sm text-slate-700">
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-vnx-primary mt-0.5" />
                  <span>
                    Phục vụ tốt cho các doanh nghiệp có lưu lượng ký số vừa phải
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-vnx-primary mt-0.5" />
                  <span>
                    Có giá trị tương đương như chữ ký tay và con dấu doanh
                    nghiệp
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-vnx-primary mt-0.5" />
                  <span>Khả năng lưu trữ lớn, tốc độ xử lý cao</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-vnx-primary mt-0.5" />
                  <span>
                    Đảm bảo tuyệt đối tính chính xác, toàn vẹn, bảo mật dữ liệu
                    khách hàng
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-vnx-primary mt-0.5" />
                  <span>
                    Quản lý giao dịch điện tử, nội dung đã ký trên môi trường
                    điện tử dễ dàng thông qua lịch sử giao dịch
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-vnx-primary mt-0.5" />
                  <span>
                    Đáp ứng tính sẵn sàng và liên tục trong việc vận hành hệ
                    thống ngay cả khi số lượng khách hàng sử dụng lớn
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-vnx-primary mt-0.5" />
                  <span>
                    Đa dạng gói cước doanh nghiệp, hỗ trợ nhanh chóng và kịp
                    thời 24/7
                  </span>
                </li>
              </ul>

              <div className="mt-8 grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-3.5">
                <Link
                  href="/tu-van?service=chu-ky-so-token"
                  className="inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-[2px] bg-vnx-primary px-4 text-xs font-bold text-white shadow-xs transition hover:bg-vnx-primary-hover sm:w-auto sm:px-6 sm:text-sm"
                >
                  Tư vấn miễn phí
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>

            <div className="order-1 flex justify-center lg:order-2">
              <div className="relative aspect-square w-full max-w-[500px] overflow-hidden rounded-[2px] border border-slate-200/80 bg-white shadow-sm lg:max-w-none">
                <Image
                  src="/service/cks.webp"
                  alt="Chữ Ký Số Token – PNTECH Việt Nam"
                  fill
                  priority
                  sizes="(max-width: 1024px) 100vw, 600px"
                  className="object-contain transition-transform duration-500 hover:scale-105"
                />
              </div>
            </div>
          </div>
        </section>

        {/* 3 Card Highlights */}
        <div className="mt-12 grid grid-cols-1 gap-8 md:grid-cols-3">
          <div className="group flex flex-col items-center text-center rounded-[2px] border border-slate-200 bg-white p-6 sm:p-7 shadow-xs transition-all duration-300 hover:border-vnx-primary/40 hover:shadow-md">
            <div className="flex h-12 w-12 items-center justify-center rounded-[2px] bg-blue-50/80 border border-blue-100 text-vnx-primary transition-all duration-300 group-hover:bg-vnx-primary group-hover:text-white">
              <BadgeCheck className="h-6 w-6 stroke-[1.8]" />
            </div>
            <h3 className="mt-4 text-base font-bold text-slate-900 group-hover:text-vnx-primary transition-colors sm:text-lg">
              Hợp chuẩn pháp lý
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
              Đầy đủ giá trị pháp lý tương đương con dấu doanh nghiệp theo Luật
              Giao dịch điện tử, áp dụng cho Thuế, Hải quan, BHXH và hợp đồng
              điện tử.
            </p>
          </div>

          <div className="group flex flex-col items-center text-center rounded-[2px] border border-slate-200 bg-white p-6 sm:p-7 shadow-xs transition-all duration-300 hover:border-vnx-primary/40 hover:shadow-md">
            <div className="flex h-12 w-12 items-center justify-center rounded-[2px] bg-blue-50/80 border border-blue-100 text-vnx-primary transition-all duration-300 group-hover:bg-vnx-primary group-hover:text-white">
              <ShieldCheck className="h-6 w-6 stroke-[1.8]" />
            </div>
            <h3 className="mt-4 text-base font-bold text-slate-900 group-hover:text-vnx-primary transition-colors sm:text-lg">
              Bảo mật & Toàn vẹn
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
              Công nghệ mã hóa PKI tiêu chuẩn quốc tế, bảo mật tuyệt đối dữ liệu
              khách hàng và đảm bảo tính toàn vẹn, chống chối bỏ cho mọi văn bản
              đã ký.
            </p>
          </div>

          <div className="group flex flex-col items-center text-center rounded-[2px] border border-slate-200 bg-white p-6 sm:p-7 shadow-xs transition-all duration-300 hover:border-vnx-primary/40 hover:shadow-md">
            <div className="flex h-12 w-12 items-center justify-center rounded-[2px] bg-blue-50/80 border border-blue-100 text-vnx-primary transition-all duration-300 group-hover:bg-vnx-primary group-hover:text-white">
              <Headset className="h-6 w-6 stroke-[1.8]" />
            </div>
            <h3 className="mt-4 text-base font-bold text-slate-900 group-hover:text-vnx-primary transition-colors sm:text-lg">
              Hỗ trợ đa kênh 24/7
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
              Đội ngũ kỹ thuật viên giàu kinh nghiệm hỗ trợ cài đặt, kích hoạt
              token và xử lý phát sinh qua Ultraview, Zalo, tổng đài 24/7.
            </p>
          </div>
        </div>

        {/* Contact Banner */}
      </div>
    </main>
  );
}
