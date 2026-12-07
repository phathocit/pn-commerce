import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import {
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  Database,
  Headset,
} from "lucide-react";

export const metadata: Metadata = {
  title: "PNTECH - Hóa Đơn Điện Tử",
  description:
    "Giải pháp phát hành hóa đơn điện tử hợp chuẩn Nghị định 123 và Thông tư 78, khởi tạo nhanh trong 15 phút, tích hợp chữ ký số và bảo mật dữ liệu doanh nghiệp.",
  alternates: { canonical: "/giai-phap-so/hoa-don-dien-tu/" },
};

export default function ElectronicInvoicePage() {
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
          <span className="font-bold text-slate-800">Hóa đơn điện tử</span>
        </nav>

        <div className="mt-8">
          <p className="text-xs font-bold uppercase tracking-wider text-vnx-primary sm:text-sm">
            Giải pháp số hóa kế toán
          </p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl lg:text-4xl">
            Hóa Đơn Điện Tử
          </h1>
        </div>

        {/* Section Hoá đơn điện tử */}
        <section className="mt-8 overflow-hidden rounded-[2px] border border-slate-200 bg-gradient-to-br from-slate-50 via-white to-blue-50/40 p-6 sm:p-8 lg:p-10 shadow-xs">
          <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-2 lg:gap-12">
            <div className="order-2 lg:order-1">
              <span className="inline-flex items-center gap-1.5 rounded-[2px] bg-blue-100/80 px-2.5 py-1 text-xs font-bold text-vnx-primary">
                Dịch vụ chuyên nghiệp
              </span>
              <h2 className="mt-3 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl lg:text-3xl">
                Giải Pháp Phát Hành Toàn Diện & Chuẩn Pháp Lý
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-slate-600 sm:text-base lg:text-lg">
                Đội ngũ chuyên gia PNTECH sẵn sàng hỗ trợ bạn triển khai nhanh
                chóng, chính xác, đảm bảo đúng quy định và tiết kiệm chi phí.
              </p>

              <ul className="mt-6 space-y-3 text-sm text-slate-700">
                <li className="flex items-center gap-2.5">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-vnx-primary" />
                  <span>
                    Tuân thủ đầy đủ Nghị định 123/2020/NĐ-CP & Thông tư
                    78/2021/TT-BTC
                  </span>
                </li>
                <li className="flex items-center gap-2.5">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-vnx-primary" />
                  <span>
                    Kết nối trực tiếp Tổng cục Thuế, khởi tạo nhanh trong 15
                    phút
                  </span>
                </li>
                <li className="flex items-center gap-2.5">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-vnx-primary" />
                  <span>
                    Đồng hành hướng dẫn và hỗ trợ kỹ thuật tận tâm 24/7
                  </span>
                </li>
              </ul>

              <div className="mt-8 grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-3.5">
                <Link
                  href="/tu-van?service=hoa-don-dien-tu"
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
                  src="/service/hddt.jpg"
                  alt="Giải pháp hóa đơn điện tử PNTECH"
                  fill
                  priority
                  sizes="(max-width: 1024px) 100vw, 600px"
                  className="object-contain transition-transform duration-500 hover:scale-105"
                />
              </div>
            </div>
          </div>
        </section>

        <div className="mt-12 grid grid-cols-1 gap-8 md:grid-cols-3">
          <div className="group flex flex-col items-center text-center rounded-[2px] border border-slate-200 bg-white p-6 sm:p-7 shadow-xs transition-all duration-300 hover:border-vnx-primary/40 hover:shadow-md">
            <div className="flex h-12 w-12 items-center justify-center rounded-[2px] bg-blue-50/80 border border-blue-100 text-vnx-primary transition-all duration-300 group-hover:bg-vnx-primary group-hover:text-white">
              <BadgeCheck className="h-6 w-6 stroke-[1.8]" />
            </div>
            <h3 className="mt-4 text-base font-bold text-slate-900 group-hover:text-vnx-primary transition-colors sm:text-lg">
              Giải pháp tối ưu
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
              Hệ thống đạt chuẩn quy định, hỗ trợ doanh nghiệp khởi tạo – lưu
              trữ – truyền nhận chứng từ thuận tiện, kết nối thông suốt với cơ
              quan Thuế.
            </p>
          </div>

          <div className="group flex flex-col items-center text-center rounded-[2px] border border-slate-200 bg-white p-6 sm:p-7 shadow-xs transition-all duration-300 hover:border-vnx-primary/40 hover:shadow-md">
            <div className="flex h-12 w-12 items-center justify-center rounded-[2px] bg-blue-50/80 border border-blue-100 text-vnx-primary transition-all duration-300 group-hover:bg-vnx-primary group-hover:text-white">
              <Database className="h-6 w-6 stroke-[1.8]" />
            </div>
            <h3 className="mt-4 text-base font-bold text-slate-900 group-hover:text-vnx-primary transition-colors sm:text-lg">
              Bảo mật & lưu trữ 10 năm
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
              Tích hợp công nghệ mã hóa tiên tiến, lưu trữ an toàn đến 10 năm.
              Phù hợp với doanh nghiệp mọi quy mô.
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
              Đội ngũ tư vấn viên hỗ trợ qua Zalo, Facebook, tổng đài và website
              – đảm bảo doanh nghiệp luôn được đồng hành.
            </p>
          </div>
        </div>

        <div className="mt-12 rounded-[2px] bg-slate-50 p-8 border border-slate-200 text-center">
          <h2 className="text-xl font-bold text-slate-900 sm:text-2xl">
            Sẵn sàng chuẩn hóa quy trình số cho doanh nghiệp?
          </h2>
          <p className="mt-2 text-sm text-slate-600 sm:text-base">
            Liên hệ ngay đội ngũ kỹ thuật PNTECH để được hướng dẫn khởi tạo và
            tích hợp nhanh trong 15 phút.
          </p>
        </div>
      </div>
    </main>
  );
}
