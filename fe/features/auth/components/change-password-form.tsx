"use client";

import { useState, useId, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2 } from "lucide-react";

import { ApiError } from "@/lib/http/api-error";
import { authApi } from "../api/auth.api";
import {
  authSessionController,
  ensureAuthenticated,
} from "../services/auth-session.controller";
import { useAuthStore } from "../stores/auth.store";
import { PasswordInput } from "./password-input";
import { ErrorSummary } from "./error-summary";
import { toast } from "@/components/shared/toast";

type ChangePasswordFormProps = {
  onSuccess?: () => void;
};

export function ChangePasswordForm({ onSuccess }: ChangePasswordFormProps = {}) {
  const router = useRouter();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [generalError, setGeneralError] = useState<string | null>(null);

  const currentPassErrorId = useId();
  const newPassErrorId = useId();
  const confirmPassErrorId = useId();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isSubmitting) return;

    const nextErrors: Record<string, string> = {};

    if (!currentPassword) {
      nextErrors.currentPassword = "Vui lòng nhập mật khẩu hiện tại.";
    }

    if (!newPassword) {
      nextErrors.newPassword = "Vui lòng nhập mật khẩu mới.";
    } else if (newPassword.length < 8) {
      nextErrors.newPassword = "Mật khẩu mới phải có ít nhất 8 ký tự.";
    } else if (newPassword.length > 128) {
      nextErrors.newPassword = "Mật khẩu không được vượt quá 128 ký tự.";
    }

    if (!confirmPassword) {
      nextErrors.confirmPassword = "Vui lòng xác nhận mật khẩu mới.";
    } else if (confirmPassword !== newPassword) {
      nextErrors.confirmPassword = "Mật khẩu xác nhận không khớp.";
    }

    if (currentPassword && newPassword && currentPassword === newPassword) {
      nextErrors.newPassword = "Mật khẩu mới phải khác mật khẩu hiện tại.";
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
      // 1. Cổng bảo vệ Auth: Đảm bảo session hợp lệ trước khi submit
      const authResult = await ensureAuthenticated();
      if (authResult.status !== "authenticated") {
        if (authResult.status === "anonymous") {
          router.replace("/?auth=login");
          return;
        }
        setGeneralError("Không thể kết nối đến máy chủ xác thực. Vui lòng thử lại sau.");
        return;
      }

      // 2. Điều phối session mutation lock
      await authSessionController.beforeChangePasswordSubmit();

      // 3. Gửi request đổi mật khẩu
      await authApi.changePassword({
        currentPassword,
        newPassword,
      });

      // 4. Success: Backend đã revokeAll và clear cookie -> FE xóa Auth state về anonymous
      useAuthStore.getState().clearAuth();

      toast.success("Đổi mật khẩu thành công. Vui lòng đăng nhập lại.");

      if (onSuccess) {
        onSuccess();
      } else {
        setIsSuccess(true);
      }
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.code === "AUTH_CURRENT_PASSWORD_INVALID") {
          setFieldErrors({
            currentPassword: error.message || "Mật khẩu hiện tại không chính xác.",
          });
          return;
        }

        if (error.code === "AUTH_NEW_PASSWORD_SAME_AS_CURRENT") {
          setFieldErrors({
            newPassword: error.message || "Mật khẩu mới phải khác mật khẩu hiện tại.",
          });
          return;
        }

        if (error.code === "AUTH_PASSWORD_CHANGE_NOT_AVAILABLE") {
          setGeneralError(
            "Tài khoản này đăng nhập bằng Google và không sử dụng mật khẩu PNTECH.",
          );
          return;
        }

        if (error.statusCode === 401) {
          useAuthStore.getState().clearAuth();
          router.replace("/?auth=login");
          return;
        }

        if (error.statusCode === 429) {
          setGeneralError(
            error.message || "Bạn đã nhập sai mật khẩu quá nhiều lần. Vui lòng thử lại sau 15 phút.",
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
          setGeneralError(error.message || "Đổi mật khẩu thất bại.");
        }
        return;
      }

      setGeneralError("Không thể kết nối đến máy chủ. Vui lòng thử lại sau.");
    } finally {
      authSessionController.afterChangePasswordSettled();
      setIsSubmitting(false);
    }
  }

  if (isSuccess) {
    return (
      <div className="grid gap-6 py-2">
        <div
          className="rounded-sm border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"
          role="status"
          aria-live="polite"
        >
          <div className="flex items-center gap-2 font-semibold text-emerald-900">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
            <span>Đổi mật khẩu thành công</span>
          </div>
          <p className="mt-2 text-slate-700">
            Mật khẩu của bạn đã được thay đổi. Tất cả phiên đăng nhập đã được đăng xuất để đảm bảo an toàn. Vui lòng đăng nhập lại bằng mật khẩu mới.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            router.push("/?auth=login");
          }}
          className="flex h-12 items-center justify-center rounded-[2px] bg-vnx-primary text-sm font-bold text-white transition hover:bg-vnx-primary-hover cursor-pointer"
        >
          Đăng nhập lại
        </button>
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

      {/* Current password */}
      <div className="grid gap-1.5">
        <label htmlFor="change-curr-pwd" className="text-sm font-bold text-slate-700">
          Mật khẩu hiện tại <span className="text-red-500">*</span>
        </label>
        <PasswordInput
          id="change-curr-pwd"
          name="currentPassword"
          autoComplete="current-password"
          placeholder="••••••••"
          value={currentPassword}
          disabled={isSubmitting}
          error={Boolean(fieldErrors.currentPassword)}
          aria-invalid={Boolean(fieldErrors.currentPassword)}
          aria-describedby={fieldErrors.currentPassword ? currentPassErrorId : undefined}
          onChange={(event) => {
            setCurrentPassword(event.target.value);
            if (fieldErrors.currentPassword) {
              setFieldErrors((prev) => {
                const next = { ...prev };
                delete next.currentPassword;
                return next;
              });
            }
          }}
        />
        {fieldErrors.currentPassword ? (
          <span id={currentPassErrorId} className="text-xs font-medium text-red-600" role="alert">
            {fieldErrors.currentPassword}
          </span>
        ) : null}
      </div>

      {/* New password */}
      <div className="grid gap-1.5">
        <label htmlFor="change-new-pwd" className="text-sm font-bold text-slate-700">
          Mật khẩu mới <span className="text-red-500">*</span>
        </label>
        <PasswordInput
          id="change-new-pwd"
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
        <label htmlFor="change-confirm-pwd" className="text-sm font-bold text-slate-700">
          Xác nhận mật khẩu mới <span className="text-red-500">*</span>
        </label>
        <PasswordInput
          id="change-confirm-pwd"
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
          <span>Đổi mật khẩu</span>
        )}
      </button>
    </form>
  );
}
