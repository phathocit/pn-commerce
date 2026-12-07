"use client";

import { useState, useId, type FormEvent } from "react";
import { ArrowLeft, CheckCircle2, Loader2 } from "lucide-react";

import { ApiError } from "@/lib/http/api-error";
import { authApi } from "../api/auth.api";
import { ErrorSummary } from "./error-summary";

type ForgotPasswordFormProps = {
  initialEmail?: string;
  onSwitchToLogin: () => void;
  onSubmittingChange?: (isSubmitting: boolean) => void;
};

export function ForgotPasswordForm({
  initialEmail = "",
  onSwitchToLogin,
  onSubmittingChange,
}: ForgotPasswordFormProps) {
  const [email, setEmail] = useState(initialEmail);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [generalError, setGeneralError] = useState<string | null>(null);

  const emailErrorId = useId();

  function updateSubmitting(value: boolean) {
    setIsSubmitting(value);
    onSubmittingChange?.(value);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isSubmitting) return;

    const normalizedEmail = email.trim().toLowerCase();
    const nextErrors: Record<string, string> = {};

    if (!normalizedEmail) {
      nextErrors.email = "Vui lòng nhập địa chỉ email.";
    } else if (!/^\S+@\S+\.\S+$/.test(normalizedEmail)) {
      nextErrors.email = "Địa chỉ email không đúng định dạng.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setGeneralError(null);
      return;
    }

    setFieldErrors({});
    setGeneralError(null);
    updateSubmitting(true);

    try {
      await authApi.forgotPassword({
        email: normalizedEmail,
      });

      // Luôn hiển thị generic success message kể cả khi email không tồn tại hoặc Google-only (bảo mật Provider Separation)
      setIsSubmitted(true);
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.statusCode === 429) {
          setGeneralError(
            error.message || "Bạn đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau.",
          );
          return;
        }

        const nextApiErrors: Record<string, string> = {};
        for (const detail of error.details) {
          if (detail.field) {
            nextApiErrors[detail.field] = detail.message;
          }
        }

        setFieldErrors(nextApiErrors);
        setGeneralError(error.message || "Gửi yêu cầu thất bại. Vui lòng thử lại.");
        return;
      }

      setGeneralError("Không thể kết nối đến máy chủ. Vui lòng thử lại sau.");
    } finally {
      updateSubmitting(false);
    }
  }

  if (isSubmitted) {
    return (
      <div className="grid gap-6 py-2">
        <div
          className="rounded-sm border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"
          role="status"
          aria-live="polite"
        >
          <div className="flex items-center gap-2 font-semibold text-emerald-900">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
            <span>Đã gửi hướng dẫn</span>
          </div>
          <p className="mt-2 text-slate-700">
            Nếu email thuộc tài khoản hợp lệ, chúng tôi đã gửi liên kết đặt lại mật khẩu đến hộp thư <strong>
              {email}
            </strong>. Vui lòng kiểm tra hộp thư (bao gồm cả thư mục spam).
          </p>
        </div>

        <div className="flex flex-col gap-3">
          <button
            type="button"
            onClick={() => {
              setIsSubmitted(false);
              setEmail("");
            }}
            className="flex h-11 items-center justify-center rounded-[2px] border border-slate-300 bg-white text-sm font-semibold text-slate-700 transition hover:bg-slate-50 cursor-pointer"
          >
            Gửi lại cho email khác
          </button>

          <button
            type="button"
            onClick={onSwitchToLogin}
            className="flex h-11 items-center justify-center rounded-[2px] bg-vnx-primary text-sm font-bold text-white transition hover:bg-vnx-primary-hover cursor-pointer"
          >
            Quay lại đăng nhập
          </button>
        </div>
      </div>
    );
  }

  return (
    <form className="grid gap-3 sm:gap-4" onSubmit={handleSubmit} noValidate>
      {/* Global alert */}
      {generalError ? (
        <div
          className="rounded-sm border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
          role="alert"
          aria-live="polite"
        >
          {generalError}
        </div>
      ) : null}

      {/* Error Summary */}
      {Object.keys(fieldErrors).length > 1 ? (
        <ErrorSummary errors={fieldErrors} />
      ) : null}

      {/* Email input */}
      <div className="grid gap-1.5">
        <label htmlFor="forgot-email" className="text-sm font-bold text-slate-700">
          Email tài khoản
        </label>
        <input
          id="forgot-email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="email@congty.vn"
          value={email}
          disabled={isSubmitting}
          aria-invalid={Boolean(fieldErrors.email)}
          aria-describedby={fieldErrors.email ? emailErrorId : undefined}
          onChange={(event) => {
            setEmail(event.target.value);
            if (fieldErrors.email) {
              setFieldErrors((prev) => {
                const next = { ...prev };
                delete next.email;
                return next;
              });
            }
          }}
          className={`h-12 border border-slate-300 px-4 font-normal text-slate-900 outline-none transition focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce] disabled:cursor-not-allowed disabled:bg-slate-100 ${
            fieldErrors.email ? "border-red-500 focus:border-red-500 focus:ring-red-100" : ""
          }`}
        />
        {fieldErrors.email ? (
          <span id={emailErrorId} className="text-xs font-medium text-red-600" role="alert">
            {fieldErrors.email}
          </span>
        ) : null}
      </div>

      {/* Submit button */}
      <button
        type="submit"
        disabled={isSubmitting}
        className="mt-2 flex h-12 items-center justify-center gap-2 rounded-[2px] bg-vnx-primary px-4 text-sm font-bold text-white transition hover:bg-vnx-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vnx-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
      >
        {isSubmitting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>Đang gửi...</span>
          </>
        ) : (
          <span>Gửi liên kết đặt lại mật khẩu</span>
        )}
      </button>

      {/* Back to Login link */}
      <div className="mt-2 text-center">
        <button
          type="button"
          onClick={onSwitchToLogin}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-vnx-primary transition hover:underline cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Quay lại đăng nhập</span>
        </button>
      </div>
    </form>
  );
}
