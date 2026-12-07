"use client";

import { useState, useId, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";

import { ApiError } from "@/lib/http/api-error";
import { authApi } from "../api/auth.api";
import { useAuthStore } from "../stores/auth.store";
import { PasswordInput } from "./password-input";
import { ErrorSummary } from "./error-summary";

export function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token")?.trim() || "";

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [isTokenInvalid, setIsTokenInvalid] = useState(!token);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [generalError, setGeneralError] = useState<string | null>(null);

  const newPassErrorId = useId();
  const confirmPassErrorId = useId();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isSubmitting) return;

    if (!token) {
      setIsTokenInvalid(true);
      return;
    }

    const nextErrors: Record<string, string> = {};

    if (!newPassword) {
      nextErrors.newPassword = "Vui lòng nhập mật khẩu mới.";
    } else if (newPassword.length < 8) {
      nextErrors.newPassword = "Mật khẩu phải có ít nhất 8 ký tự.";
    } else if (newPassword.length > 128) {
      nextErrors.newPassword = "Mật khẩu không được vượt quá 128 ký tự.";
    }

    if (!confirmPassword) {
      nextErrors.confirmPassword = "Vui lòng xác nhận mật khẩu mới.";
    } else if (confirmPassword !== newPassword) {
      nextErrors.confirmPassword = "Mật khẩu xác nhận không khớp.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setGeneralError(null);
      return;
    }

    setFieldErrors({});
    setGeneralError(null);
    setIsSubmitting(true);

    try {
      await authApi.resetPassword({
        token,
        newPassword,
      });

      // Clear local auth state nếu browser đang có phiên đăng nhập cũ
      useAuthStore.getState().clearAuth();

      setIsSuccess(true);
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.code === "AUTH_RESET_TOKEN_INVALID") {
          setIsTokenInvalid(true);
          setGeneralError(
            "Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.",
          );
          return;
        }

        const nextApiErrors: Record<string, string> = {};
        for (const detail of error.details) {
          if (detail.field) {
            nextApiErrors[detail.field] = detail.message;
          }
        }

        if (Object.keys(nextApiErrors).length > 0) {
          setFieldErrors(nextApiErrors);
        } else {
          setGeneralError(error.message || "Đặt lại mật khẩu thất bại.");
        }
        return;
      }

      setGeneralError("Không thể kết nối đến máy chủ. Vui lòng thử lại.");
    } finally {
      setIsSubmitting(false);
    }
  }

  if (isTokenInvalid) {
    return (
      <div className="grid gap-6">
        <div
          className="rounded-sm border border-red-200 bg-red-50 p-4 text-sm text-red-800"
          role="alert"
          aria-live="polite"
        >
          <div className="flex items-center gap-2 font-semibold text-red-900">
            <AlertCircle className="h-5 w-5 shrink-0 text-red-600" aria-hidden="true" />
            <span>Liên kết không hợp lệ</span>
          </div>
          <p className="mt-2 text-slate-700">
            Liên kết đặt lại mật khẩu không hợp lệ, đã được sử dụng hoặc đã quá thời hạn hiệu lực.
          </p>
        </div>

        <Link
          href="/?auth=forgot"
          className="flex h-12 items-center justify-center rounded-sm bg-vnx-primary text-sm font-bold text-white transition hover:bg-vnx-primary-hover cursor-pointer"
        >
          Yêu cầu liên kết mới
        </Link>
      </div>
    );
  }

  if (isSuccess) {
    return (
      <div className="grid gap-6">
        <div
          className="rounded-sm border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"
          role="status"
          aria-live="polite"
        >
          <div className="flex items-center gap-2 font-semibold text-emerald-900">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
            <span>Đặt lại mật khẩu thành công</span>
          </div>
          <p className="mt-2 text-slate-700">
            Mật khẩu của bạn đã được cập nhật thành công. Vui lòng đăng nhập bằng mật khẩu mới để tiếp tục.
          </p>
        </div>

        <Link
          href="/?auth=login"
          className="flex h-12 items-center justify-center rounded-sm bg-vnx-primary text-sm font-bold text-white transition hover:bg-vnx-primary-hover cursor-pointer"
        >
          Đăng nhập ngay
        </Link>
      </div>
    );
  }

  return (
    <form className="grid gap-4" onSubmit={handleSubmit} noValidate>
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

      {/* New password */}
      <div className="grid gap-1.5">
        <label htmlFor="reset-new-pwd" className="text-sm font-bold text-slate-700">
          Mật khẩu mới <span className="text-red-500">*</span>
        </label>
        <PasswordInput
          id="reset-new-pwd"
          name="newPassword"
          autoComplete="new-password"
          placeholder="Tối thiểu 8 ký tự"
          value={newPassword}
          disabled={isSubmitting}
          error={Boolean(fieldErrors.newPassword)}
          aria-invalid={Boolean(fieldErrors.newPassword)}
          aria-describedby={fieldErrors.newPassword ? newPassErrorId : undefined}
          onChange={(event) => {
            setNewPassword(event.target.value);
            if (fieldErrors.newPassword) {
              setFieldErrors((prev) => {
                const next = { ...prev };
                delete next.newPassword;
                return next;
              });
            }
          }}
        />
        {fieldErrors.newPassword ? (
          <span id={newPassErrorId} className="text-xs font-medium text-red-600" role="alert">
            {fieldErrors.newPassword}
          </span>
        ) : null}
      </div>

      {/* Confirm password */}
      <div className="grid gap-1.5">
        <label htmlFor="reset-confirm-pwd" className="text-sm font-bold text-slate-700">
          Xác nhận mật khẩu mới <span className="text-red-500">*</span>
        </label>
        <PasswordInput
          id="reset-confirm-pwd"
          name="confirmPassword"
          autoComplete="new-password"
          placeholder="Nhập lại mật khẩu mới"
          value={confirmPassword}
          disabled={isSubmitting}
          error={Boolean(fieldErrors.confirmPassword)}
          aria-invalid={Boolean(fieldErrors.confirmPassword)}
          aria-describedby={fieldErrors.confirmPassword ? confirmPassErrorId : undefined}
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
        />
        {fieldErrors.confirmPassword ? (
          <span id={confirmPassErrorId} className="text-xs font-medium text-red-600" role="alert">
            {fieldErrors.confirmPassword}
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
            <span>Đang xử lý...</span>
          </>
        ) : (
          <span>Đặt lại mật khẩu</span>
        )}
      </button>

      <div className="mt-2 text-center">
        <Link
          href="/?auth=login"
          className="text-sm font-semibold text-vnx-primary transition hover:underline"
        >
          Quay lại đăng nhập
        </Link>
      </div>
    </form>
  );
}
