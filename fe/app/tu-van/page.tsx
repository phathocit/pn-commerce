import type { Metadata } from "next";
import Link from "next/link";
import { getConsultationService } from "@/lib/consultation-services";
import { ConsultationLayout } from "./consultation-layout";

export const metadata: Metadata = {
  title: "PNTECH – Tư vấn & Hỗ trợ kỹ thuật",
  description:
    "Liên hệ đội ngũ chuyên gia PNTECH để được tư vấn thiết bị, giải pháp hạ tầng và báo giá tối ưu.",
  alternates: { canonical: "/tu-van/" },
};

type ConsultingPageProps = {
  searchParams: Promise<{ service?: string | string[] }>;
};

export default async function ConsultingPage({
  searchParams,
}: ConsultingPageProps) {
  const { service: serviceQuery } = await searchParams;
  const serviceSlug = Array.isArray(serviceQuery)
    ? serviceQuery[0]
    : serviceQuery;
  const selectedService = getConsultationService(serviceSlug);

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
          <span className="font-bold text-slate-800">Tư vấn</span>
        </nav>

        <div className="mt-8">
          <p className="text-xs font-bold uppercase tracking-wider text-vnx-primary sm:text-sm">
            Hỗ trợ khách hàng
          </p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl lg:text-4xl">
            Tư Vấn & Hỗ Trợ Kỹ Thuật
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-600 sm:mt-4 sm:text-base sm:leading-7">
            {selectedService
              ? `Bạn đang quan tâm đến dịch vụ ${selectedService.label}. Để lại thông tin, đội ngũ PNTECH sẽ tư vấn giải pháp phù hợp với nhu cầu của bạn.`
              : "Hãy để lại thông tin hoặc liên hệ trực tiếp với chúng tôi để nhận tư vấn cấu hình, giải pháp và chính sách giá tốt nhất cho doanh nghiệp."}
          </p>
        </div>

        <ConsultationLayout key={selectedService?.slug ?? "all-services"} initialServiceSlug={selectedService?.slug} />
      </div>
    </main>
  );
}
