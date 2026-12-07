"use client";

import { useState, useId, type FormEvent } from "react";
import { Loader2 } from "lucide-react";

import { ApiError } from "@/lib/http/api-error";
import { authApi } from "../api/auth.api";
import { PasswordInput } from "./password-input";
import { ErrorSummary } from "./error-summary";
import { toast } from "@/components/shared/toast";

type RegisterFormProps = {
  initialEmail?: string;
  onRegistered: (email: string) => void;
  onSubmittingChange?: (isSubmitting: boolean) => void;
};

export function RegisterForm({
  initialEmail = "",
  onRegistered,
  onSubmittingChange,
}: RegisterFormProps) {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState(initialEmail);
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const nameErrorId = useId();
  const emailErrorId = useId();
  const phoneErrorId = useId();
  const passwordErrorId = useId();
  const confirmPasswordErrorId = useId();

  function updateSubmitting(value: boolean) {
    setIsSubmitting(value);
    onSubmittingChange?.(value);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isSubmitting) return;

    const normalizedEmail = email.trim().toLowerCase();
    const normalizedName = fullName.trim();
    const normalizedPhone = phone.trim();
    const nextErrors: Record<string, string> = {};

    if (!normalizedName) {
      nextErrors.fullName = "Vui lòng nhập họ và tên.";
    } else if (normalizedName.length < 2) {
      nextErrors.fullName = "Họ tên phải có ít nhất 2 ký tự.";
    } else if (normalizedName.length > 100) {
      nextErrors.fullName = "Họ tên không được vượt quá 100 ký tự.";
    }

    if (!normalizedEmail) {
      nextErrors.email = "Vui lòng nhập địa chỉ email.";
    } else if (!/^\S+@\S+\.\S+$/.test(normalizedEmail)) {
      nextErrors.email = "Địa chỉ email không đúng định dạng.";
    }

    if (!normalizedPhone) {
      nextErrors.phone = "Vui lòng nhập số điện thoại.";
    } else if (normalizedPhone.length < 8 || normalizedPhone.length > 20) {
      nextErrors.phone = "Số điện thoại không hợp lệ (8 - 20 ký tự).";
    }

    if (!password) {
      nextErrors.password = "Vui lòng nhập mật khẩu.";
    } else if (password.length < 8) {
      nextErrors.password = "Mật khẩu phải có ít nhất 8 ký tự.";
    } else if (password.length > 128) {
      nextErrors.password = "Mật khẩu không được vượt quá 128 ký tự.";
    }

    if (!confirmPassword) {
      nextErrors.confirmPassword = "Vui lòng xác nhận mật khẩu.";
    } else if (confirmPassword !== password) {
      nextErrors.confirmPassword = "Mật khẩu nhập lại không khớp.";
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
      await authApi.register({
        fullName: normalizedName,
        email: normalizedEmail,
        phone: normalizedPhone,
        password,
      });

      toast.success("Tạo tài khoản thành công! Hãy đăng nhập để bắt đầu.");
      onRegistered(normalizedEmail);
    } catch (error) {
      if (error instanceof ApiError) {
        const nextApiErrors: Record<string, string> = {};

        for (const detail of error.details) {
          if (detail.field) {
            nextApiErrors[detail.field] = detail.message;
          }
        }

        setFieldErrors(nextApiErrors);
        setGeneralError(error.message || "Đăng ký thất bại. Vui lòng kiểm tra lại thông tin.");
        return;
      }

      setGeneralError("Không thể kết nối đến máy chủ. Vui lòng thử lại sau.");
    } finally {
      updateSubmitting(false);
    }
  }

  return (
    <form className="grid grid-cols-2 gap-x-3 gap-y-2.5 sm:grid-cols-1 sm:gap-3.5" onSubmit={handleSubmit} noValidate>
      {/* Global error alert */}
      {generalError ? (
        <div
          className="col-span-2 rounded-sm border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 sm:col-span-1 sm:px-4 sm:py-3 sm:text-sm"
          role="alert"
          aria-live="polite"
        >
          {generalError}
        </div>
      ) : null}

      {/* Error Summary when multiple errors exist */}
      {Object.keys(fieldErrors).length > 1 ? (
        <div className="col-span-2 sm:col-span-1"><ErrorSummary errors={fieldErrors} /></div>
      ) : null}

      {/* Full Name */}
      <div className="col-span-2 grid min-w-0 gap-1 sm:col-span-1">
        <label htmlFor="reg-fullname" className="text-sm font-bold text-slate-700">
          Họ và tên <span className="text-red-500">*</span>
        </label>
        <input
          id="reg-fullname"
          name="fullName"
          autoComplete="name"
          placeholder="Nguyễn Văn A"
          value={fullName}
          disabled={isSubmitting}
          aria-invalid={Boolean(fieldErrors.fullName)}
          aria-describedby={fieldErrors.fullName ? nameErrorId : undefined}
          onChange={(event) => {
            setFullName(event.target.value);
            if (fieldErrors.fullName) {
              setFieldErrors((prev) => {
                const next = { ...prev };
                delete next.fullName;
                return next;
              });
            }
          }}
          className={`h-11 min-w-0 border border-slate-300 px-2 text-base font-normal text-slate-900 outline-none transition focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce] disabled:cursor-not-allowed disabled:bg-slate-100 sm:px-4 ${
            fieldErrors.fullName ? "border-red-500 focus:border-red-500 focus:ring-red-100" : ""
          }`}
        />
        {fieldErrors.fullName ? (
          <span id={nameErrorId} className="text-xs font-medium text-red-600" role="alert">
            {fieldErrors.fullName}
          </span>
        ) : null}
      </div>

      {/* Email */}
      <div className="col-span-2 grid min-w-0 gap-1 sm:col-span-1">
        <label htmlFor="reg-email" className="text-sm font-bold text-slate-700">
          Email <span className="text-red-500">*</span>
        </label>
        <input
          id="reg-email"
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
          className={`h-11 min-w-0 border border-slate-300 px-2 text-base font-normal text-slate-900 outline-none transition focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce] disabled:cursor-not-allowed disabled:bg-slate-100 sm:px-4 ${
            fieldErrors.email ? "border-red-500 focus:border-red-500 focus:ring-red-100" : ""
          }`}
        />
        {fieldErrors.email ? (
          <span id={emailErrorId} className="text-xs font-medium text-red-600" role="alert">
            {fieldErrors.email}
          </span>
        ) : null}
      </div>

      {/* Phone */}
      <div className="col-span-2 grid min-w-0 gap-1 sm:col-span-1">
        <label htmlFor="reg-phone" className="text-sm font-bold text-slate-700">
          Số điện thoại <span className="text-red-500">*</span>
        </label>
        <input
          id="reg-phone"
          name="phone"
          type="tel"
          autoComplete="tel"
          placeholder="0901234567"
          value={phone}
          disabled={isSubmitting}
          aria-invalid={Boolean(fieldErrors.phone)}
          aria-describedby={fieldErrors.phone ? phoneErrorId : undefined}
          onChange={(event) => {
            setPhone(event.target.value);
            if (fieldErrors.phone) {
              setFieldErrors((prev) => {
                const next = { ...prev };
                delete next.phone;
                return next;
              });
            }
          }}
          className={`h-11 min-w-0 border border-slate-300 px-2 text-base font-normal text-slate-900 outline-none transition focus:border-vnx-primary focus:ring-2 focus:ring-[#dce8ce] disabled:cursor-not-allowed disabled:bg-slate-100 sm:px-4 ${
            fieldErrors.phone ? "border-red-500 focus:border-red-500 focus:ring-red-100" : ""
          }`}
        />
        {fieldErrors.phone ? (
          <span id={phoneErrorId} className="text-xs font-medium text-red-600" role="alert">
            {fieldErrors.phone}
          </span>
        ) : null}
      </div>

      {/* Password with Show/Hide toggle */}
      <div className="col-span-2 grid min-w-0 gap-1 sm:col-span-1">
        <label htmlFor="reg-password" className="text-sm font-bold text-slate-700">
          Mật khẩu <span className="text-red-500">*</span>
        </label>
        <PasswordInput
          id="reg-password"
          name="password"
          autoComplete="new-password"
          placeholder="••••••••"
          value={password}
          disabled={isSubmitting}
          error={Boolean(fieldErrors.password)}
          aria-invalid={Boolean(fieldErrors.password)}
          aria-describedby={fieldErrors.password ? passwordErrorId : undefined}
          onChange={(event) => {
            setPassword(event.target.value);
            if (fieldErrors.password) {
              setFieldErrors((prev) => {
                const next = { ...prev };
                delete next.password;
                return next;
              });
            }
          }}
          className="h-12 text-base"
        />
        {fieldErrors.password ? (
          <span id={passwordErrorId} className="text-xs font-medium text-red-600" role="alert">
            {fieldErrors.password}
          </span>
        ) : null}
      </div>

      {/* Confirm Password with Show/Hide toggle */}
      <div className="col-span-2 grid min-w-0 gap-1 sm:col-span-1">
        <label htmlFor="reg-confirm-password" className="text-sm font-bold text-slate-700">
          Nhập lại mật khẩu <span className="text-red-500">*</span>
        </label>
        <PasswordInput
          id="reg-confirm-password"
          name="confirmPassword"
          autoComplete="new-password"
          placeholder="Nhập lại"
          value={confirmPassword}
          disabled={isSubmitting}
          error={Boolean(fieldErrors.confirmPassword)}
          aria-invalid={Boolean(fieldErrors.confirmPassword)}
          aria-describedby={fieldErrors.confirmPassword ? confirmPasswordErrorId : undefined}
          onChange={(event) => {
            setConfirmPassword(event.target.value);
            if (fieldErrors.confirmPassword) {
              setFieldErrors((prev) => {
                const next = { ...prev };
                delete next.confirmPassword;
                return next;
              });
            }
          }}
          className="h-12 text-base"
        />
        {fieldErrors.confirmPassword ? (
          <span id={confirmPasswordErrorId} className="text-xs font-medium text-red-600" role="alert">
            {fieldErrors.confirmPassword}
          </span>
        ) : null}
      </div>

      {/* Submit Button */}
      <button
        type="submit"
        disabled={isSubmitting}
        className="col-span-2 mt-0.5 flex h-10 items-center justify-center gap-2 rounded-[2px] bg-vnx-primary px-3 text-sm font-bold text-white transition hover:bg-vnx-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vnx-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer sm:col-span-1 sm:mt-2 sm:h-12 sm:px-4"
      >
        {isSubmitting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>Đang tạo tài khoản...</span>
          </>
        ) : (
          <span>Đăng ký tài khoản</span>
        )}
      </button>
    </form>
  );
}
