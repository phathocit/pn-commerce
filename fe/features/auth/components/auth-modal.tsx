"use client";

import { useEffect, useLayoutEffect, useRef, useState, useCallback } from "react";
import { useSearchParams, usePathname } from "next/navigation";
import { X } from "lucide-react";

import { LoginForm } from "./login-form";
import { RegisterForm } from "./register-form";
import { ForgotPasswordForm } from "./forgot-password-form";
import { GoogleLoginButton } from "./google-login-button";

type AuthMode = "login" | "register" | "forgot";

export function AuthModal() {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const authParam = searchParams.get("auth");
  const isOpen = authParam === "login" || authParam === "register" || authParam === "forgot";
  const mode: AuthMode = (authParam as AuthMode) || "login";

  const [isPanelVisible, setIsPanelVisible] = useState(false);
  const [shouldLoadGoogle, setShouldLoadGoogle] = useState(mode !== "forgot");
  const [isContentMounted, setIsContentMounted] = useState(isOpen);
  const [sharedEmail, setSharedEmail] = useState("");
  const [registerSuccessMessage, setRegisterSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [panelAnimation, setPanelAnimation] = useState<"idle" | "jiggle">("idle");

  const modalRef = useRef<HTMLDivElement>(null);
  const lastActiveElementRef = useRef<HTMLElement | null>(null);
  const loginTabRef = useRef<HTMLButtonElement>(null);
  const registerTabRef = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    setIsPanelVisible(isOpen);
    if (isOpen) setIsContentMounted(true);
  }, [isOpen]);

  useEffect(() => {
    if (mode !== "forgot") setShouldLoadGoogle(true);
  }, [mode]);

  useEffect(() => {
    if (isOpen || !isContentMounted) return;
    const timer = window.setTimeout(() => setIsContentMounted(false), 250);
    return () => window.clearTimeout(timer);
  }, [isOpen, isContentMounted]);

  // Check if any visible non-disabled input has user data (dirty state)
  const hasDirtyFields = useCallback((): boolean => {
    if (!modalRef.current) return false;
    const inputs = modalRef.current.querySelectorAll<HTMLInputElement>(
      'input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"])',
    );
    return Array.from(inputs).some((input) => !input.disabled && input.value.trim().length > 0);
  }, []);

  // Jiggle via panelAnimation state: safely transitions idle -> jiggle without re-triggering enter fade
  const triggerJiggle = useCallback(() => {
    setPanelAnimation("idle");
    requestAnimationFrame(() => {
      setPanelAnimation("jiggle");
    });
  }, []);

  // Close modal and remove auth-related params
  const closeModal = useCallback(() => {
    if (isSubmitting) return;

    const params = new URLSearchParams(searchParams.toString());
    params.delete("auth");
    params.delete("returnUrl");

    const newQuery = params.toString();
    const newPath = newQuery ? `${pathname}?${newQuery}` : pathname;

    window.history.replaceState(null, "", newPath);

    // Return focus to trigger element if available
    if (lastActiveElementRef.current) {
      lastActiveElementRef.current.focus();
    }
  }, [isSubmitting, pathname, searchParams]);

  // Backdrop click: close if clean, jiggle modal if has data
  const handleBackdropClick = useCallback(() => {
    if (isSubmitting) return;
    if (hasDirtyFields()) {
      triggerJiggle();
      return;
    }
    closeModal();
  }, [isSubmitting, hasDirtyFields, triggerJiggle, closeModal]);

  // Switch modal mode while preserving valid email and updating URL
  const switchMode = useCallback(
    (newMode: AuthMode) => {
      if (isSubmitting) return;

      const params = new URLSearchParams(searchParams.toString());
      params.set("auth", newMode);

      window.history.replaceState(null, "", `${pathname}?${params.toString()}`);
    },
    [isSubmitting, pathname, searchParams],
  );

  // Handle focus retention and scroll locking with scrollbar-gap compensation
  useEffect(() => {
    if (isOpen) {
      lastActiveElementRef.current = document.activeElement as HTMLElement;
      // Compensate scrollbar width to prevent layout shift
      const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
      document.body.style.overflow = "hidden";
      if (scrollbarWidth > 0) {
        document.body.style.paddingRight = `${scrollbarWidth}px`;
      }

      // Focus first input or active tab on next tick
      const timer = setTimeout(() => {
        if (!modalRef.current) return;
        if (window.matchMedia("(max-width: 639px)").matches) return;
        const firstInput = modalRef.current.querySelector<HTMLElement>(
          'input:not([disabled]), button[role="tab"][aria-selected="true"]',
        );
        firstInput?.focus({ preventScroll: true });
      }, 50);

      return () => {
        clearTimeout(timer);
        document.body.style.overflow = "";
        document.body.style.paddingRight = "";
      };
    } else {
      document.body.style.overflow = "";
      document.body.style.paddingRight = "";
    }
  }, [isOpen]);

  // Handle Escape key and focus trap
  useEffect(() => {
    if (!isOpen) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (!isSubmitting) {
          closeModal();
        }
        return;
      }

      if (event.key === "Tab") {
        if (!modalRef.current) return;

        const focusableElements = modalRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        if (focusableElements.length === 0) return;

        const firstElement = focusableElements[0];
        const lastElement = focusableElements[focusableElements.length - 1];

        if (event.shiftKey) {
          if (document.activeElement === firstElement) {
            lastElement.focus();
            event.preventDefault();
          }
        } else {
          if (document.activeElement === lastElement) {
            firstElement.focus();
            event.preventDefault();
          }
        }
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isSubmitting, closeModal]);

  return (
    <div
      aria-hidden={!isOpen}
      inert={!isOpen}
      className={`fixed inset-0 z-[200] flex items-end justify-center bg-slate-900/60 px-1 transition-opacity duration-200 motion-reduce:transition-none sm:items-center sm:p-4 ${isPanelVisible ? "opacity-100" : "pointer-events-none opacity-0"}`}
      role="presentation"
      onClick={handleBackdropClick}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal={isOpen}
        inert={!isOpen}
        aria-labelledby="auth-modal-title"
        onClick={(e) => e.stopPropagation()}
        onAnimationEnd={(e) => {
          if (e.animationName === "modal-jiggle") {
            setPanelAnimation("idle");
          }
        }}
        className={`relative max-h-[100dvh] w-full will-change-transform overscroll-contain overflow-y-auto rounded-t-xl bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-2xl transition-transform duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none sm:max-h-[92dvh] sm:max-w-[460px] sm:rounded-xl sm:p-8 ${isPanelVisible ? "translate-y-0 sm:scale-100" : "translate-y-full sm:translate-y-2 sm:scale-95"} ${panelAnimation === "jiggle" ? "animate-modal-jiggle" : ""}`}
      >
        {isContentMounted ? (
          <>
        {/* Close Button */}
        <button
          type="button"
          onClick={closeModal}
          disabled={isSubmitting}
          aria-label="Đóng cửa sổ đăng nhập"
          className="absolute right-3 top-3 cursor-pointer rounded-[2px] p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vnx-primary disabled:opacity-50 sm:right-4 sm:top-4"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>

        {/* Modal Header */}
        <div className="mb-3 pr-9 sm:mb-6 sm:pr-0">
          <h2
            id="auth-modal-title"
            className="text-xl font-bold tracking-tight text-vnx-navy sm:text-2xl"
          >
            {mode === "forgot" ? "Quên mật khẩu" : mode === "register" ? "Tạo tài khoản" : "Chào mừng bạn"}
          </h2>
          {mode !== "register" && (
            <p className="mt-1.5 text-xs text-slate-500">
              {mode === "forgot"
                ? "Nhập địa chỉ email tài khoản để nhận liên kết đặt lại mật khẩu"
                : "Đăng nhập hoặc đăng ký tài khoản để trải nghiệm dịch vụ"}
            </p>
          )}
        </div>

        {/* Login / Register Tabs: ONLY shown in login or register mode */}
        {mode !== "forgot" ? (
          <div
            role="tablist"
            aria-label="Phương thức tài khoản"
            className="mb-3 grid grid-cols-2 gap-1 rounded-[2px] bg-slate-100 p-1 sm:mb-6"
          >
            <button
              ref={loginTabRef}
              id="tab-login"
              role="tab"
              type="button"
              tabIndex={mode === "login" ? 0 : -1}
              aria-selected={mode === "login"}
              aria-controls="panel-login"
              onClick={() => {
                setRegisterSuccessMessage(null);
                switchMode("login");
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight") {
                  registerTabRef.current?.focus();
                  switchMode("register");
                }
              }}
              className={`flex h-10 items-center justify-center rounded-[2px] text-sm font-bold transition duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vnx-primary ${
                mode === "login"
                  ? "bg-vnx-primary text-white shadow-sm"
                  : "text-slate-600 hover:bg-slate-200/80 hover:text-slate-900"
              }`}
            >
              Đăng nhập
            </button>

            <button
              ref={registerTabRef}
              id="tab-register"
              role="tab"
              type="button"
              tabIndex={mode === "register" ? 0 : -1}
              aria-selected={mode === "register"}
              aria-controls="panel-register"
              onClick={() => {
                setRegisterSuccessMessage(null);
                switchMode("register");
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowLeft") {
                  loginTabRef.current?.focus();
                  switchMode("login");
                }
              }}
              className={`flex h-10 items-center justify-center rounded-[2px] text-sm font-bold transition duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vnx-primary ${
                mode === "register"
                  ? "bg-vnx-primary text-white shadow-sm"
                  : "text-slate-600 hover:bg-slate-200/80 hover:text-slate-900"
              }`}
            >
              Đăng ký
            </button>
          </div>
        ) : null}

        {/* Register Success Banner if just registered */}
        {registerSuccessMessage && mode === "login" ? (
          <div
            className="mb-4 rounded-sm border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"
            role="status"
            aria-live="polite"
          >
            {registerSuccessMessage}
          </div>
        ) : null}

        {/* Tab Panels */}
        {mode === "login" ? (
          <div
            id="panel-login"
            role="tabpanel"
            aria-labelledby="tab-login"
            className="grid gap-4 sm:gap-5"
          >
            <LoginForm
              initialEmail={sharedEmail}
              onSwitchToForgot={() => switchMode("forgot")}
              onSuccess={closeModal}
              onSubmittingChange={setIsSubmitting}
            />

          </div>
        ) : mode === "register" ? (
          <div
            id="panel-register"
            role="tabpanel"
            aria-labelledby="tab-register"
            className="grid gap-4 sm:gap-5"
          >
            <RegisterForm
              initialEmail={sharedEmail}
              onRegistered={(email) => {
                setSharedEmail(email);
                setRegisterSuccessMessage("Tạo tài khoản thành công! Bạn có thể đăng nhập ngay.");
                switchMode("login");
              }}
              onSubmittingChange={setIsSubmitting}
            />

          </div>
        ) : (
          <div className="grid gap-4">
            <ForgotPasswordForm
              initialEmail={sharedEmail}
              onSwitchToLogin={() => switchMode("login")}
              onSubmittingChange={setIsSubmitting}
            />
          </div>
        )}
          </>
        ) : null}
        <div
          aria-hidden={!isContentMounted || mode === "forgot"}
          inert={!isContentMounted || mode === "forgot"}
          style={{ width: "min(calc(100vw - 40px), 396px)" }}
          className={mode !== "forgot" && isContentMounted ? "mt-4 sm:mt-5" : "invisible pointer-events-none fixed left-[-10000px] top-0"}
        >
          <div className="mb-4 flex items-center gap-3 text-xs font-semibold uppercase tracking-wider text-slate-400 sm:mb-5">
            <span className="h-px flex-1 bg-slate-200" />
            <span>hoặc</span>
            <span className="h-px flex-1 bg-slate-200" />
          </div>
          {shouldLoadGoogle ? <GoogleLoginButton mode={mode === "register" ? "register" : "login"} /> : <div className="min-h-11" aria-hidden="true" />}
        </div>
      </div>
    </div>
  );
}
