"use client";

import { useState, useId, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";

import { ApiError } from "@/lib/http/api-error";
import { authApi } from "../api/auth.api";
import { authSessionController } from "../services/auth-session.controller";
import { useAuthStore } from "../stores/auth.store";
import { getSafeReturnUrl } from "../utils/url.util";
import { PasswordInput } from "./password-input";
import { ErrorSummary } from "./error-summary";
import { toast } from "@/components/shared/toast";

type LoginFormProps = {
  initialEmail?: string;
  onSwitchToForgot?: () => void;
  onSuccess?: () => void;
  onSubmittingChange?: (isSubmitting: boolean) => void;
};

export function LoginForm({
  initialEmail = "",
  onSwitchToForgot,
  onSuccess,
  onSubmittingChange,
}: LoginFormProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const emailErrorId = useId();
  const passwordErrorId = useId();

  function updateSubmitting(value: boolean) {
    setIsSubmitting(value);
    onSubmittingChange?.(value);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isSubmitting) return;

    const normalizedEmail = email.trim().toLowerCase();
    const nextFieldErrors: Record<string, string> = {};

    if (!normalizedEmail) {
      nextFieldErrors.email = "Vui lòng nhập địa chỉ email.";
    } else if (!/^\S+@\S+\.\S+$/.test(normalizedEmail)) {
      nextFieldErrors.email = "Địa chỉ email không đúng định dạng.";
    }

    if (!password) {
      nextFieldErrors.password = "Vui lòng nhập mật khẩu.";
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      setGeneralError(null);
      return;
    }

    setFieldErrors({});
    setGeneralError(null);
    updateSubmitting(true);

    try {
      const coordination = await authSessionController.beforeLoginSubmit();
      if (coordination === "already_authenticated") {
        const returnUrl = getSafeReturnUrl(searchParams.get("returnUrl"));
        onSuccess?.();
        router.replace(returnUrl);
        router.refresh();
        return;
      }

      const result = await authApi.login({
        email: normalizedEmail,
        password,
      });

      useAuthStore.getState().setAuthenticated(result.accessToken, result.user);

      // Best-effort profile sync to ensure latest avatar and user details are mapped
      authApi.getProfile().then((profile) => {
        if (profile) {
          useAuthStore.getState().updateUserSubset({
            avatar: profile.avatar,
            fullName: profile.fullName,
          });
        }
      }).catch(() => {});

      toast.success(`Chào mừng trở lại, ${result.user.fullName || "bạn"}!`);

      let returnUrl = getSafeReturnUrl(searchParams.get("returnUrl"));
      if (result.user.role === "ADMIN") {
        returnUrl = "/admin";
      }

      onSuccess?.();
      router.replace(returnUrl);
    } catch (error) {
      if (error instanceof ApiError) {
        const nextErrors: Record<string, string> = {};

        for (const detail of error.details) {
          if (detail.field) {
            nextErrors[detail.field] = detail.message;
          }
        }

        setFieldErrors(nextErrors);

        switch (error.code) {
          case "AUTH_INVALID_CREDENTIALS":
            setGeneralError("Email hoặc mật khẩu không chính xác.");
            break;

          case "AUTH_USE_GOOGLE_LOGIN":
            setGeneralError(
              "Tài khoản này được đăng ký bằng Google. Vui lòng tiếp tục bằng nút Đăng nhập với Google.",
            );
            break;

          case "AUTH_ACCOUNT_INACTIVE":
          case "AUTH_USER_INACTIVE":
            setGeneralError("Tài khoản của bạn hiện đang bị khóa hoặc chưa kích hoạt.");
            break;

          default:
            setGeneralError(error.message || "Đăng nhập thất bại. Vui lòng thử lại.");
        }
        return;
      }

      setGeneralError("Không thể kết nối đến máy chủ. Vui lòng thử lại sau.");
    } finally {
      authSessionController.afterLoginSettled();
      updateSubmitting(false);
    }
  }

  return (
    <form className="grid gap-3 sm:gap-4" onSubmit={handleSubmit} noValidate>
      {/* Global / Business Error Alert */}
      {generalError ? (
        <div
          className="rounded-sm border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
          role="alert"
          aria-live="polite"
        >
          {generalError}
        </div>
      ) : null}

      {/* Error Summary if multiple field errors exist */}
      {Object.keys(fieldErrors).length > 1 ? (
        <ErrorSummary errors={fieldErrors} />
      ) : null}

      {/* Email Input */}
      <div className="grid gap-1.5">
        <label htmlFor="login-email" className="text-sm font-bold text-slate-700">
          Email
        </label>
        <input
          id="login-email"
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

      {/* Password Input with Show/Hide toggle */}
      <div className="grid grid-cols-[1fr_auto] gap-1.5">
        <label htmlFor="login-password" className="text-sm font-bold text-slate-700">
          Mật khẩu
        </label>
        <div className="col-span-2 row-start-2">
          <PasswordInput
            id="login-password"
            name="password"
            autoComplete="current-password"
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
          />
        </div>
        {onSwitchToForgot ? (
          <button
            type="button"
            onClick={onSwitchToForgot}
            className="col-start-2 row-start-1 justify-self-end text-xs font-semibold text-vnx-primary transition hover:underline cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-vnx-primary"
          >
            Quên mật khẩu?
          </button>
        ) : null}
        {fieldErrors.password ? (
          <span id={passwordErrorId} className="text-xs font-medium text-red-600" role="alert">
            {fieldErrors.password}
          </span>
        ) : null}
      </div>

      {/* Submit Button */}
      <button
        type="submit"
        disabled={isSubmitting}
        className="mt-2 flex h-12 items-center justify-center gap-2 rounded-[2px] bg-vnx-primary px-4 text-sm font-bold text-white transition hover:bg-vnx-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vnx-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
      >
        {isSubmitting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>Đang đăng nhập...</span>
          </>
        ) : (
          <span>Đăng nhập</span>
        )}
      </button>
    </form>
  );
}
