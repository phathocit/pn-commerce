import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";

import { ProfilePanel } from "@/features/auth/components/profile-panel";

export const metadata: Metadata = {
  title: "PNTECH – Thông tin tài khoản",
  description:
    "Quản lý hồ sơ cá nhân, địa chỉ giao hàng và bảo mật tài khoản tại PNTECH.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function AccountProfilePage() {
  return (
    <main className="min-h-[calc(100vh-140px)] bg-slate-50/50 py-8 sm:py-12 text-vnx-text">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8">
        <nav
          aria-label="Breadcrumb"
          className="mb-6 flex items-center gap-2 text-sm text-slate-500"
        >
          <Link
            href="/"
            className="transition hover:text-vnx-primary cursor-pointer"
          >
            Trang chủ
          </Link>
          <span aria-hidden="true">/</span>
          <span className="font-bold text-slate-800">Tài khoản</span>
        </nav>

        <div className="mb-8">
          <h1 className="text-2xl font-bold tracking-tight text-vnx-navy sm:text-3xl">
            Tài khoản của tôi
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Quản lý thông tin cá nhân, địa chỉ giao hàng và thiết lập bảo mật
            cho tài khoản của bạn.
          </p>
        </div>

        <Suspense
          fallback={
            <div aria-busy="true" className="flex flex-col gap-6 lg:flex-row lg:items-start">
              <div className="w-full shrink-0 rounded-[4px] border border-[#e2e8df] bg-white p-2 lg:w-[250px]">
                <div className="mb-2 h-10 animate-pulse rounded-[3px] bg-[#edf7dc]" />
                <div className="h-10 animate-pulse rounded-[3px] bg-[#f1f4ee]" />
              </div>
              <div className="flex-1 rounded-[4px] border border-[#e2e8df] bg-white p-6 sm:p-8">
                <div className="h-28 w-28 animate-pulse rounded-full bg-[#edf7dc]" />
              </div>
            </div>
          }
        >
          <ProfilePanel />
        </Suspense>
      </div>
    </main>
  );
}
