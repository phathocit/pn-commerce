"use client";

import { useEffect, useState, useCallback, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { RefreshCw, WifiOff, AlertCircle, UserRound, KeyRound, ShoppingBag, MapPin, Heart } from "lucide-react";

import { authApi } from "../api/auth.api";
import { authSessionController } from "../services/auth-session.controller";
import { useAuthStore } from "../stores/auth.store";
import type { UserProfile } from "../types/auth.type";
import { ProfileAvatarCard } from "./profile-avatar-card";
import { ProfileInfoForm } from "./profile-info-form";
import { ChangePasswordForm } from "./change-password-form";
import { OrderHistoryPanel } from "./order-history-panel";
import { CustomerAddressBook } from "@/features/addresses/components/customer-address-book";
import { CustomerWishlistPanel } from "./customer-wishlist-panel";

type AccountTab = "profile" | "orders" | "addresses" | "security" | "favorites";

export function ProfilePanel() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [, startTransition] = useTransition();

  const tabParam = searchParams.get("tab");
  const activeTab: AccountTab = tabParam === "security" ? "security" : tabParam === "orders" ? "orders" : tabParam === "addresses" ? "addresses" : tabParam === "favorites" ? "favorites" : "profile";

  const status = useAuthStore((state) => state.status);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isLoadingProfile, setIsLoadingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [isRetryingAuth, setIsRetryingAuth] = useState(false);

  // 1. Chuyển hướng nếu anonymous: đưa về trang chủ (không tự động mở AuthModal khi logout)
  useEffect(() => {
    if (status === "anonymous") {
      router.replace("/");
    }
  }, [status, router]);

  const loadProfile = useCallback(async () => {
    setIsLoadingProfile(true);
    setProfileError(null);
    try {
      const data = await authApi.getProfile();
      setProfile(data);
    } catch {
      setProfileError("Không thể tải thông tin hồ sơ. Vui lòng thử lại.");
    } finally {
      setIsLoadingProfile(false);
    }
  }, []);

  // 2. Fetch authoritative profile when authenticated
  useEffect(() => {
    if (status !== "authenticated") return;
    let active = true;
    authApi.getProfile()
      .then((data) => { if (active) setProfile(data); })
      .catch(() => { if (active) setProfileError("Không thể tải thông tin hồ sơ. Vui lòng thử lại."); })
      .finally(() => { if (active) setIsLoadingProfile(false); });
    return () => { active = false; };
  }, [status]);

  function handleTabChange(tab: AccountTab) {
    startTransition(() => {
      router.replace(`/tai-khoan/?tab=${tab}`, { scroll: false });
    });
  }

  // 3. Loading state: skeleton theo đúng layout 2 cột
  if (status === "loading" || (status === "authenticated" && !profile && !profileError) || (isLoadingProfile && !profile)) {
    return (
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start animate-pulse" aria-label="Đang tải thông tin tài khoản">
        {/* Sidebar skeleton */}
        <div className="w-full lg:w-[250px] shrink-0 rounded-md border border-slate-200 bg-white p-2">
          <div className="h-10 bg-slate-200 rounded mb-2" />
          <div className="h-10 bg-slate-100 rounded mb-2" />
          <div className="h-10 bg-slate-100 rounded mb-2" />
          <div className="h-10 bg-slate-100 rounded" />
        </div>
        {/* Content skeleton */}
        <div className="flex-1 rounded-md border border-slate-200 bg-white p-6 sm:p-8">
          <div className="mb-6 border-b border-slate-100 pb-4"><div className="h-6 w-40 rounded bg-slate-200"/><div className="mt-2 h-3 w-64 max-w-full rounded bg-slate-100"/></div>
          <div className="flex items-center gap-6 pb-6 border-b border-slate-100">
            <div className="h-28 w-28 rounded-full bg-slate-200 shrink-0" />
            <div className="grid gap-2 flex-1">
              <div className="h-5 w-48 bg-slate-200 rounded" />
              <div className="h-4 w-72 bg-slate-100 rounded" />
            </div>
          </div>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <div className="h-11 bg-slate-100 rounded" />
            <div className="h-11 bg-slate-100 rounded" />
            <div className="h-11 bg-slate-100 rounded" />
            <div className="h-11 bg-slate-100 rounded" />
          </div>
        </div>
      </div>
    );
  }

  // 4. Anonymous state: đang chuyển hướng
  if (status === "anonymous") {
    return (
      <div className="py-12 text-center text-sm text-slate-500">
        Đang chuyển hướng đến trang đăng nhập...
      </div>
    );
  }

  // 5. Unavailable state
  if (status === "unavailable") {
    return (
      <div className="mx-auto max-w-lg rounded-lg border border-amber-200 bg-amber-50 p-6 sm:p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-600">
          <WifiOff className="h-6 w-6" />
        </div>
        <div className="mt-3">
          <h3 className="text-base font-bold text-amber-900">
            Không thể xác minh phiên đăng nhập
          </h3>
          <p className="mt-1 text-sm text-amber-700">
            Mất kết nối với máy chủ xác thực. Vui lòng bấm thử lại để tiếp tục.
          </p>
        </div>
        <button
          type="button"
          disabled={isRetryingAuth}
          onClick={async () => {
            setIsRetryingAuth(true);
            try {
              await authSessionController.manualRetry();
            } finally {
              setIsRetryingAuth(false);
            }
          }}
          className="mt-5 inline-flex h-10 items-center justify-center gap-2 rounded-[2px] bg-amber-600 px-6 text-sm font-bold text-white transition hover:bg-amber-700 disabled:opacity-60 cursor-pointer"
        >
          <RefreshCw className={`h-4 w-4 ${isRetryingAuth ? "animate-spin" : ""}`} />
          <span>{isRetryingAuth ? "Đang thử lại..." : "Thử lại"}</span>
        </button>
      </div>
    );
  }

  // 6. Error state khi load profile thất bại
  if (profileError && !profile) {
    return (
      <div className="mx-auto max-w-lg rounded-lg border border-red-200 bg-red-50 p-6 sm:p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-red-600">
          <AlertCircle className="h-6 w-6" />
        </div>
        <div className="mt-3">
          <h3 className="text-base font-bold text-red-900">{profileError}</h3>
          <p className="mt-1 text-sm text-red-700">
            Đã xảy ra sự cố khi tải dữ liệu từ máy chủ.
          </p>
        </div>
        <button
          type="button"
          onClick={loadProfile}
          className="mt-5 inline-flex h-10 items-center justify-center gap-2 rounded-[2px] bg-red-600 px-6 text-sm font-bold text-white transition hover:bg-red-700 cursor-pointer"
        >
          <RefreshCw className="h-4 w-4" />
          <span>Tải lại</span>
        </button>
      </div>
    );
  }

  if (!profile) return null;

  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:gap-6">
      {/* Mobile account tabs */}
      <div
        role="tablist"
        aria-label="Điều hướng tài khoản"
        className="grid grid-cols-3 gap-1.5 lg:hidden rounded-[2px] border border-slate-200 bg-slate-100 p-1"
      >
        <button
          role="tab"
          type="button"
          aria-selected={activeTab === "orders"}
          onClick={() => handleTabChange("orders")}
          className={`flex h-10 min-w-0 items-center justify-start gap-3 rounded-[2px] px-1 text-xs font-bold transition cursor-pointer ${
            activeTab === "orders" ? "bg-white text-vnx-primary shadow-xs" : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <ShoppingBag className="h-4 w-4 shrink-0" />
          <span>Đơn hàng</span>
        </button>

        <button
          role="tab"
          type="button"
          aria-selected={activeTab === "profile"}
          aria-controls="account-panel-profile"
          id="tab-btn-profile-mobile"
          onClick={() => handleTabChange("profile")}
          className={`flex h-10 min-w-0 items-center justify-start gap-3 rounded-[2px] px-1 text-xs font-bold transition cursor-pointer ${
            activeTab === "profile"
              ? "bg-white text-vnx-primary shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <UserRound className="h-4 w-4 shrink-0" />
          <span>Hồ sơ</span>
        </button>

        <button
          role="tab"
          type="button"
          aria-selected={activeTab === "security"}
          aria-controls="account-panel-security"
          id="tab-btn-security-mobile"
          onClick={() => handleTabChange("security")}
          className={`flex h-10 min-w-0 items-center justify-start gap-3 rounded-[2px] px-1 text-xs font-bold transition cursor-pointer ${
            activeTab === "security"
              ? "bg-white text-vnx-primary shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <KeyRound className="h-4 w-4 shrink-0" />
          <span>Bảo mật</span>
        </button>

        <button
          role="tab"
          type="button"
          aria-selected={activeTab === "addresses"}
          aria-controls="account-panel-addresses"
          id="tab-btn-addresses-mobile"
          onClick={() => handleTabChange("addresses")}
          className={`flex h-10 min-w-0 items-center justify-start gap-3 rounded-[2px] px-1 text-xs font-bold transition cursor-pointer ${
            activeTab === "addresses" ? "bg-white text-vnx-primary shadow-xs" : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <MapPin className="h-4 w-4 shrink-0" />
          <span>Địa chỉ</span>
        </button>
        <button
          role="tab"
          type="button"
          aria-selected={activeTab === "favorites"}
          aria-controls="account-panel-favorites"
          id="tab-btn-favorites-mobile"
          onClick={() => handleTabChange("favorites")}
          className={`flex h-10 min-w-0 items-center justify-start gap-3 rounded-[2px] px-1 text-xs font-bold transition cursor-pointer ${activeTab === "favorites" ? "bg-white text-vnx-primary shadow-xs" : "text-slate-600 hover:text-slate-900"}`}
        >
          <Heart className="h-4 w-4 shrink-0" />
          <span>Yêu thích</span>
        </button>
      </div>

      {/* Desktop Vertical Sidebar (~240-260px) */}
      <div
        role="tablist"
        aria-label="Điều hướng tài khoản"
        className="hidden lg:block w-[250px] shrink-0 rounded-md border border-slate-200 bg-white p-2 shadow-xs space-y-1"
      >
        <button
          role="tab"
          type="button"
          aria-selected={activeTab === "profile"}
          aria-controls="account-panel-profile"
          id="tab-btn-profile-desktop"
          onClick={() => handleTabChange("profile")}
          className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-[2px] text-sm font-bold transition text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vnx-primary ${
            activeTab === "profile"
              ? "bg-vnx-primary text-white shadow-xs"
              : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
          }`}
        >
          <UserRound className="h-4 w-4 shrink-0" />
          <span>Thông tin tài khoản</span>
        </button>

        <button
          role="tab"
          type="button"
          aria-selected={activeTab === "orders"}
          aria-controls="account-panel-orders"
          id="tab-btn-orders-desktop"
          onClick={() => handleTabChange("orders")}
          className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-[2px] text-sm font-bold transition text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vnx-primary ${
            activeTab === "orders"
              ? "bg-vnx-primary text-white shadow-xs"
              : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
          }`}
        >
          <ShoppingBag className="h-4 w-4 shrink-0" />
          <span>Lịch sử đơn hàng</span>
        </button>

        <button
          role="tab"
          type="button"
          aria-selected={activeTab === "addresses"}
          aria-controls="account-panel-addresses"
          id="tab-btn-addresses-desktop"
          onClick={() => handleTabChange("addresses")}
          className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-[2px] text-sm font-bold transition text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vnx-primary ${
            activeTab === "addresses"
              ? "bg-vnx-primary text-white shadow-xs"
              : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
          }`}
        >
          <MapPin className="h-4 w-4 shrink-0" />
          <span>Sổ địa chỉ</span>
        </button>

        <button
          role="tab"
          type="button"
          aria-selected={activeTab === "favorites"}
          aria-controls="account-panel-favorites"
          id="tab-btn-favorites-desktop"
          onClick={() => handleTabChange("favorites")}
          className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-[2px] text-sm font-bold transition text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vnx-primary ${activeTab === "favorites" ? "bg-vnx-primary text-white shadow-xs" : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"}`}
        >
          <Heart className="h-4 w-4 shrink-0" />
          <span>Yêu thích</span>
        </button>

        <button
          role="tab"
          type="button"
          aria-selected={activeTab === "security"}
          aria-controls="account-panel-security"
          id="tab-btn-security-desktop"
          onClick={() => handleTabChange("security")}
          className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-[2px] text-sm font-bold transition text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vnx-primary ${
            activeTab === "security"
              ? "bg-vnx-primary text-white shadow-xs"
              : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
          }`}
        >
          <KeyRound className="h-4 w-4 shrink-0" />
          <span>Bảo mật tài khoản</span>
        </button>
      </div>

      {/* Main Content Area */}
      <section className="flex-1 rounded-md border border-slate-200 bg-white p-6 sm:p-8 shadow-xs">
        {activeTab === "orders" ? (
          <div id="account-panel-orders" role="tabpanel" aria-labelledby="tab-btn-orders-desktop">
            <OrderHistoryPanel initialOrderId={searchParams.get("orderId") ?? undefined} initialOrderCode={searchParams.get("orderCode") ?? undefined} />
          </div>
        ) : activeTab === "favorites" ? (
          <CustomerWishlistPanel />
        ) : activeTab === "addresses" ? (
          <div id="account-panel-addresses" role="tabpanel" aria-labelledby="tab-btn-addresses-desktop">
            <CustomerAddressBook />
          </div>
        ) : activeTab === "profile" ? (
          <div
            id="account-panel-profile"
            role="tabpanel"
            aria-labelledby="tab-btn-profile-desktop"
            className="grid gap-8"
          >
            <div className="border-b border-slate-100 pb-4">
              <h2 className="text-lg font-bold tracking-tight text-vnx-navy sm:text-xl">
                Hồ sơ cá nhân
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Quản lý thông tin hồ sơ và chi tiết liên hệ của bạn tại PNTECH.
              </p>
            </div>

            {/* Avatar Section */}
            <ProfileAvatarCard
              avatar={profile.avatar}
              fullName={profile.fullName}
              onAvatarUpdated={(newAvatar) => {
                setProfile((prev) => (prev ? { ...prev, avatar: newAvatar } : prev));
              }}
            />

            {/* Info Form Section */}
            <ProfileInfoForm
              profile={profile}
              onProfileUpdated={(updated) => {
                setProfile(updated);
              }}
            />
          </div>
        ) : (
          <div
            id="account-panel-security"
            role="tabpanel"
            aria-labelledby="tab-btn-security-desktop"
            className="grid gap-6 max-w-xl"
          >
            <div className="border-b border-slate-100 pb-4">
              <h2 className="text-lg font-bold tracking-tight text-vnx-navy sm:text-xl">
                Bảo mật tài khoản
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                {profile.authMethod === "LOCAL"
                  ? "Thay đổi mật khẩu đăng nhập định kỳ để tăng cường an toàn tài khoản."
                  : "Thông tin và phương thức xác thực tài khoản của bạn."}
              </p>
            </div>

            {profile.authMethod === "LOCAL" ? (
              <ChangePasswordForm />
            ) : (
              <div className="rounded-md border border-slate-200 bg-slate-50/70 p-5">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white shadow-xs">
                    <svg className="h-5 w-5" viewBox="0 0 24 24">
                      <path
                        fill="#4285F4"
                        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.8-2.4 3.66v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.15z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.94H1.27v3.13C3.26 21.36 7.35 24 12 24z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.28 14.26c-.25-.72-.38-1.49-.38-2.26s.13-1.54.38-2.26V6.61H1.27C.46 8.23 0 10.06 0 12s.46 3.77 1.27 5.39l4.01-3.13z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.35 0 3.26 2.64 1.27 6.61l4.01 3.13c.95-2.84 3.6-4.99 6.72-4.99z"
                      />
                    </svg>
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Đăng nhập bằng Google
                    </h3>
                    <p className="text-xs text-slate-500">
                      Tài khoản liên kết: {profile.email}
                    </p>
                  </div>
                </div>
                <p className="mt-4 text-xs text-slate-600 leading-relaxed">
                  Tài khoản này được đăng ký và xác thực thông qua Google. Mật khẩu và bảo mật đăng nhập được quản lý trực tiếp bởi tài khoản Google của bạn.
                </p>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
