"use client";

import Script from "next/script";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { ApiError } from "@/lib/http/api-error";

import { authApi } from "../api/auth.api";
import { browserApi } from "@/lib/http/browser-api";
import { authSessionController } from "../services/auth-session.controller";
import { useAuthStore } from "../stores/auth.store";
import { getSafeReturnUrl } from "../utils/url.util";
import { toast } from "@/components/shared/toast";

type GoogleCredentialResponse = {
  credential?: string;
};

type GoogleIdApi = {
  initialize(options: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
  }): void;
  renderButton(
    parent: HTMLElement,
    options: {
      type?: "standard" | "icon";
      theme?: "outline" | "filled_blue" | "filled_black";
      size?: "large" | "medium" | "small";
      text?: "signin_with" | "signup_with" | "continue_with" | "signin";
      shape?: "rectangular" | "pill" | "circle" | "square";
      width?: number;
      locale?: string;
    },
  ): void;
};

declare global {
  interface Window {
    google?: {
      accounts: {
        id: GoogleIdApi;
      };
    };
  }
}

export function GoogleLoginButton({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const buttonRef = useRef<HTMLDivElement>(null);
  const initializedRef = useRef(false);
  const renderedButtonKeyRef = useRef("");
  const submittingRef = useRef(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [clientId, setClientId] = useState<string | null>(null);
  const [configLoaded, setConfigLoaded] = useState(false);
  const [isScriptLoaded, setIsScriptLoaded] = useState(false);
  const [isButtonRendered, setIsButtonRendered] = useState(false);

  const handleCredential = useCallback(
    async (credentialResponse: GoogleCredentialResponse) => {
      if (!credentialResponse.credential || submittingRef.current) {
        return;
      }

      submittingRef.current = true;
      setErrorMessage(null);
      setIsSubmitting(true);

      try {
        const coordination = await authSessionController.beforeLoginSubmit();
        if (coordination === "already_authenticated") {
          const returnUrl = getSafeReturnUrl(
            new URLSearchParams(window.location.search).get("returnUrl"),
          );
          router.replace(returnUrl);
          router.refresh();
          return;
        }

        const result = await authApi.googleLogin({
          idToken: credentialResponse.credential,
        });

        useAuthStore
          .getState()
          .setAuthenticated(result.accessToken, result.user);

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

        let returnUrl = getSafeReturnUrl(
          new URLSearchParams(window.location.search).get("returnUrl"),
        );
        if (result.user.role === "ADMIN") {
          returnUrl = "/admin";
        }

        router.replace(returnUrl);
        router.refresh();
      } catch (error) {
        if (error instanceof ApiError) {
          switch (error.code) {
            case "AUTH_USE_LOCAL_LOGIN":
              setErrorMessage(
                "Email này đã được đăng ký bằng mật khẩu. Vui lòng đăng nhập bằng email và mật khẩu.",
              );
              break;

            case "USER_ACCOUNT_INACTIVE":
            case "AUTH_ACCOUNT_INACTIVE":
            case "AUTH_USER_INACTIVE":
              setErrorMessage("Tài khoản hiện không hoạt động.");
              break;

            default:
              setErrorMessage(error.message || "Đăng nhập Google thất bại.");
          }
        } else {
          setErrorMessage("Không thể kết nối đến máy chủ. Vui lòng thử lại.");
        }
      } finally {
        authSessionController.afterLoginSettled();
        submittingRef.current = false;
        setIsSubmitting(false);
      }
    },
    [router],
  );

  const initializeGoogle = useCallback(() => {
    if (
      !isScriptLoaded ||
      !clientId ||
      !window.google ||
      !buttonRef.current
    ) {
      return;
    }

    if (!initializedRef.current) {
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: handleCredential,
      });
      initializedRef.current = true;
    }

    const width = Math.min(400, Math.floor(buttonRef.current.clientWidth));
    const text = mode === "register" ? "signup_with" : "signin_with";
    const renderKey = `${width}:${text}`;
    if (width < 1 || renderedButtonKeyRef.current === renderKey) return;

    buttonRef.current.replaceChildren();

    window.google.accounts.id.renderButton(buttonRef.current, {
      type: "standard",
      theme: "outline",
      size: "large",
      text,
      shape: "rectangular",
      width,
      locale: "vi",
    });

    renderedButtonKeyRef.current = renderKey;
    setIsButtonRendered(true);
  }, [clientId, handleCredential, isScriptLoaded, mode]);

  useEffect(() => {
    let active = true;
    browserApi<{ googleClientId: string }>("/integrations/public", {
      skipAuth: true,
      cache: "no-store",
    })
      .then((settings) => {
        if (active) setClientId(settings.googleClientId || null);
      })
      .catch(() => {
        if (active) setClientId(null);
      })
      .finally(() => {
        if (active) setConfigLoaded(true);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    initializeGoogle();
  }, [initializeGoogle]);

  useEffect(() => {
    const element = buttonRef.current;
    if (!element) return;
    const observer = new ResizeObserver(initializeGoogle);
    observer.observe(element);
    return () => observer.disconnect();
  }, [initializeGoogle]);

  if (configLoaded && !clientId) {
    return (
      <div className="border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
        Đăng nhập Google hiện chưa được cấu hình. Vui lòng thử lại sau.
      </div>
    );
  }

  return (
    <div className="grid w-full gap-3">
      <Script
        src="https://accounts.google.com/gsi/client?hl=vi"
        strategy="lazyOnload"
        onLoad={() => setIsScriptLoaded(true)}
      />

      <div className="relative min-h-11 w-full">
        {!isButtonRendered && (
          <div className="absolute inset-0 flex items-center justify-center gap-3 border border-slate-300 bg-white text-sm text-slate-500" role="status" aria-label="Đang tải nút đăng nhập Google">
            <span className="h-[18px] w-[18px] rounded-full bg-slate-200 motion-safe:animate-pulse" />
            <span>Đang tải đăng nhập Google...</span>
          </div>
        )}
        <div
          ref={buttonRef}
          aria-hidden={!isButtonRendered}
          className={`flex min-h-11 w-full min-w-0 justify-center ${
            isButtonRendered ? "" : "invisible pointer-events-none"
          } ${
            isSubmitting ? "pointer-events-none opacity-60" : ""
          }`}
          aria-busy={isSubmitting}
        />
      </div>

      {errorMessage ? (
        <div
          className="border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
          role="alert"
          aria-live="polite"
        >
          {errorMessage}
        </div>
      ) : null}
    </div>
  );
}
