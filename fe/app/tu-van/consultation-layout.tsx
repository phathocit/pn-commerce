"use client";

import { useState } from "react";
import {
  consultationServices,
  getConsultationService,
} from "@/lib/consultation-services";
import { ConsultationForm } from "./consultation-form";

type ConsultationLayoutProps = {
  initialServiceSlug?: string;
};

export function ConsultationLayout({
  initialServiceSlug,
}: ConsultationLayoutProps) {
  const [serviceSlug, setServiceSlug] = useState(initialServiceSlug ?? "");
  const selectedService = getConsultationService(serviceSlug);

  return (
    <>
      <div className="mt-10 grid items-start gap-6 lg:grid-cols-2">
        <section
          aria-live="polite"
          className="border border-slate-200 bg-white p-5 sm:p-6"
        >
          {selectedService ? (
            <>
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-vnx-primary">
                Dịch vụ bạn quan tâm
              </p>
              <h2 className="mt-2 text-lg font-bold text-slate-900 sm:text-xl">
                {selectedService.label}
              </h2>
              <p className="mt-3 text-sm leading-6 text-slate-600">
                {selectedService.description}
              </p>
              <div className="mt-6 border-t border-slate-100 pt-5">
                <h3 className="text-sm font-semibold text-slate-900">
                  Phạm vi tư vấn
                </h3>
                <ul className="mt-3 space-y-2.5">
                  {selectedService.details.map((detail) => (
                    <li key={detail} className="flex gap-3 text-sm leading-6 text-slate-600">
                      <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 bg-vnx-primary" />
                      <span>{detail}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="mt-6 border-t border-slate-100 pt-5">
                <h3 className="text-sm font-semibold text-slate-900">
                  Cách PNTECH tiếp nhận yêu cầu
                </h3>
                <ol className="mt-3 grid gap-2 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
                  {[
                    "Tiếp nhận thông tin và hiện trạng",
                    "Trao đổi phương án phù hợp",
                    "Thống nhất bước triển khai tiếp theo",
                  ].map((step, index) => (
                    <li key={step} className="flex items-start gap-2.5 bg-slate-50 p-3 text-xs leading-5 text-slate-600">
                      <span className="grid h-5 w-5 shrink-0 place-items-center bg-blue-100 text-xs font-bold text-vnx-primary">
                        {index + 1}
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              </div>
              <p className="mt-5 border-l-2 border-vnx-primary bg-blue-50/70 px-4 py-3 text-sm leading-6 text-slate-700">
                Để được tư vấn sát hơn, bạn có thể ghi thêm quy mô sử dụng, thiết bị
                hiện có, yêu cầu ưu tiên và thời gian dự kiến trong biểu mẫu bên cạnh.
              </p>
            </>
          ) : (
            <>
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-vnx-primary">
                Dịch vụ PNTECH
              </p>
              <h2 className="mt-2 text-lg font-bold text-slate-900 sm:text-xl">
                Giải pháp công nghệ cho nhu cầu của bạn
              </h2>
              <p className="mt-3 text-sm leading-6 text-slate-600">
                PNTECH tiếp nhận nhu cầu từ thiết bị công nghệ đến hạ tầng và dịch
                vụ số. Chọn một dịch vụ trong biểu mẫu để xem phạm vi tư vấn cụ thể;
                nếu bạn chưa xác định được hướng phù hợp, hãy mô tả hiện trạng để
                đội ngũ cùng bạn làm rõ nhu cầu.
              </p>
              <div className="mt-6 grid gap-3 sm:grid-cols-2">
                {consultationServices.map((service) => (
                  <article key={service.slug} className="border border-slate-200 bg-slate-50/70 p-4">
                    <h3 className="text-[15px] font-semibold text-slate-900 lg:text-sm">
                      {service.label}
                    </h3>
                    <p className="mt-1.5 text-[13px] leading-5 text-slate-600 lg:text-sm">
                      {service.description}
                    </p>
                    <ul className="mt-3 space-y-1.5 border-t border-slate-200 pt-3">
                      {service.details.slice(0, 2).map((detail) => (
                        <li key={detail} className="flex gap-2 text-[13px] leading-5 text-slate-600 lg:text-sm">
                          <span aria-hidden="true" className="mt-1.5 h-1 w-1 shrink-0 bg-vnx-primary" />
                          <span>{detail}</span>
                        </li>
                      ))}
                    </ul>
                  </article>
                ))}
              </div>
              <div className="mt-5 border-t border-slate-100 pt-5">
                <h3 className="text-[15px] font-semibold text-slate-900 lg:text-sm">Quy trình tư vấn</h3>
                <div className="mt-3 grid gap-2 sm:grid-cols-3">
                  {["Tiếp nhận nhu cầu", "Làm rõ hiện trạng", "Đề xuất hướng xử lý"].map((step, index) => (
                    <div key={step} className="flex items-center gap-2.5 bg-blue-50/70 p-3 text-[13px] font-medium leading-5 text-slate-700 lg:text-sm">
                      <span className="grid h-5 w-5 shrink-0 place-items-center bg-blue-100 text-[13px] font-bold text-vnx-primary lg:text-xs">{index + 1}</span>
                      {step}
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </section>

        <ConsultationForm
          initialServiceSlug={initialServiceSlug}
          onServiceChange={setServiceSlug}
        />
      </div>

    </>
  );
}
