"use client";

import { useState, type FormEvent } from "react";
import {
  consultationServices,
  getConsultationService,
} from "@/lib/consultation-services";

type ConsultationFormProps = {
  initialServiceSlug?: string;
  onServiceChange?: (slug: string) => void;
};

const fieldClassName =
  "mt-1.5 h-11 w-full rounded-[2px] border border-slate-300 bg-white px-4 text-sm text-slate-900 outline-none transition focus:border-vnx-primary focus:ring-2 focus:ring-vnx-primary/20";

export function ConsultationForm({
  initialServiceSlug,
  onServiceChange,
}: ConsultationFormProps) {
  const [serviceSlug, setServiceSlug] = useState(initialServiceSlug ?? "");
  const selectedService = getConsultationService(serviceSlug);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [company, setCompany] = useState("");
  const [needs, setNeeds] = useState(
    selectedService
      ? `Tôi cần được tư vấn về ${selectedService.label}. ${selectedService.description}`
      : "",
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);

  function handleServiceChange(value: string) {
    setServiceSlug(value);
    onServiceChange?.(value);
    const service = getConsultationService(value);
    if (service) {
      setNeeds(`Tôi cần được tư vấn về ${service.label}. ${service.description}`);
    } else {
      setNeeds(value === "other" ? "Tôi cần được tư vấn về dịch vụ khác." : "");
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");

    try {
      const response = await fetch("/api/v1/mail/consultation/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          phone,
          company,
          serviceSlug: serviceSlug || undefined,
          serviceName:
            selectedService?.label ??
            (serviceSlug === "other" ? "Dịch vụ khác" : "Tư vấn chung"),
          needs,
        }),
      });

      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(
          response.status === 429
            ? "Bạn đã gửi nhiều yêu cầu trong thời gian ngắn. Vui lòng thử lại sau."
            : result?.message ?? "Chưa gửi được yêu cầu. Vui lòng thử lại.",
        );
      }

      setSubmitted(true);
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Chưa gửi được yêu cầu. Vui lòng thử lại.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (submitted) {
    return (
      <div
        aria-live="polite"
        className="rounded-[2px] border border-emerald-200 bg-emerald-50 p-8 shadow-xs"
      >
        <p className="text-sm font-bold uppercase tracking-wider text-emerald-700">
          Đã nhận yêu cầu
        </p>
        <h3 className="mt-2 text-xl font-bold text-slate-900 sm:text-2xl">
          Cảm ơn {name} đã liên hệ PNTECH
        </h3>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Yêu cầu tư vấn {selectedService?.label.toLowerCase() ?? "của bạn"} đã
          được gửi. Đội ngũ PNTECH sẽ liên hệ theo thông tin bạn đã cung cấp.
        </p>
        <button
          className="mt-6 rounded-[2px] border border-emerald-300 bg-white px-4 py-2 text-sm font-semibold text-emerald-800 transition hover:bg-emerald-100"
          onClick={() => setSubmitted(false)}
          type="button"
        >
          Gửi yêu cầu khác
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-[2px] border border-slate-200 bg-slate-50/70 p-6 shadow-xs sm:p-8">
      <div className="mb-6 border-b border-slate-200 pb-5">
        <p className="text-xs font-bold uppercase tracking-wider text-vnx-primary sm:text-sm">
          Phiếu yêu cầu
        </p>
        <h3 className="mt-1 text-lg font-bold text-slate-900 sm:text-xl">
          {selectedService
            ? `Tư vấn ${selectedService.label}`
            : "Gửi thông tin cần tư vấn"}
        </h3>
      </div>
      <p className="text-sm leading-6 text-slate-600">
        Điền thông tin liên hệ và mô tả thêm nhu cầu để đội ngũ PNTECH chuẩn bị
        tư vấn sát với thực tế.
      </p>

      <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
        <div>
          <label
            className="block text-sm font-semibold text-slate-700"
            htmlFor="consultation-service"
          >
            Dịch vụ cần tư vấn
          </label>
          <select
            className={fieldClassName}
            id="consultation-service"
            onChange={(event) => handleServiceChange(event.target.value)}
            value={serviceSlug}
          >
            <option value="">Chọn dịch vụ</option>
            {consultationServices.map((service) => (
              <option key={service.slug} value={service.slug}>
                {service.label}
              </option>
            ))}
            <option value="other">Dịch vụ khác</option>
          </select>
        </div>
        <div>
          <label
            className="block text-sm font-semibold text-slate-700"
            htmlFor="consultation-name"
          >
            Họ và tên
          </label>
          <input
            autoComplete="name"
            className={fieldClassName}
            id="consultation-name"
            maxLength={120}
            onChange={(event) => setName(event.target.value)}
            placeholder="Nguyễn Văn A"
            required
            value={name}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              className="block text-sm font-semibold text-slate-700"
              htmlFor="consultation-phone"
            >
              Số điện thoại
            </label>
            <input
              autoComplete="tel"
              className={fieldClassName}
              id="consultation-phone"
              maxLength={25}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="0901 xxx xxx"
              required
              type="tel"
              value={phone}
            />
          </div>
          <div>
            <label
              className="block text-sm font-semibold text-slate-700"
              htmlFor="consultation-email"
            >
              Email
            </label>
            <input
              autoComplete="email"
              className={fieldClassName}
              id="consultation-email"
              maxLength={254}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="ban@congty.vn"
              required
              type="email"
              value={email}
            />
          </div>
        </div>
        <div>
          <label
            className="block text-sm font-semibold text-slate-700"
            htmlFor="consultation-company"
          >
            Công ty <span className="font-normal text-slate-400">(không bắt buộc)</span>
          </label>
          <input
            autoComplete="organization"
            className={fieldClassName}
            id="consultation-company"
            maxLength={160}
            onChange={(event) => setCompany(event.target.value)}
            placeholder="Tên công ty"
            value={company}
          />
        </div>
        <div>
          <label
            className="block text-sm font-semibold text-slate-700"
            htmlFor="consultation-needs"
          >
            Nội dung cần tư vấn
          </label>
          <textarea
            className="mt-1.5 min-h-32 w-full rounded-[2px] border border-slate-300 bg-white p-4 text-sm leading-6 text-slate-900 outline-none transition focus:border-vnx-primary focus:ring-2 focus:ring-vnx-primary/20"
            id="consultation-needs"
            maxLength={2000}
            onChange={(event) => setNeeds(event.target.value)}
            placeholder="Mô tả quy mô, hiện trạng hoặc yêu cầu của bạn..."
            required
            value={needs}
          />
        </div>
        {error && (
          <p
            aria-live="polite"
            className="rounded-[2px] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            role="alert"
          >
            {error}
          </p>
        )}
        <button
          className="flex h-12 w-full cursor-pointer items-center justify-center rounded-[2px] bg-vnx-primary px-6 text-sm font-bold text-white shadow-sm transition hover:bg-vnx-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
          disabled={submitting}
          type="submit"
        >
          {submitting ? "Đang gửi yêu cầu..." : "Gửi yêu cầu tư vấn"}
        </button>
        <p className="text-center text-xs leading-5 text-slate-500">
          Thông tin của bạn chỉ được dùng để liên hệ và tư vấn dịch vụ.
        </p>
      </form>
    </div>
  );
}
