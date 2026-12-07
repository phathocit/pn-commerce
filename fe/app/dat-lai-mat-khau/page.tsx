import { Suspense } from "react";
import type { Metadata } from "next";

import { EmptyStatePage } from "@/components/shared/empty-state-page";
import { ResetPasswordForm } from "@/features/auth/components/reset-password-form";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export const metadata: Metadata = {
  title: "PNTECH - Đặt lại mật khẩu",
  description: "Đặt lại mật khẩu mới cho tài khoản PNTECH.",
  robots: {
    index: false,
    follow: false,
  },
  referrer: "no-referrer",
};

function ResetPasswordFormFallback() {
  return (
    <div aria-busy="true" className="grid gap-4">
      <div className="h-12 animate-pulse rounded-[4px] bg-[#f1f4ee]" />
      <div className="h-12 animate-pulse rounded-[4px] bg-[#f1f4ee]" />
      <div className="h-12 animate-pulse rounded-[4px] bg-[#edf7dc]" />
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <EmptyStatePage
      description="Nhập mật khẩu mới cho tài khoản của bạn để hoàn tất việc đặt lại."
      eyebrow="Bảo mật tài khoản"
      title="Đặt lại mật khẩu"
      maxWidth="auth"
    >
      <Suspense fallback={<ResetPasswordFormFallback />}>
        <ResetPasswordForm />
      </Suspense>
    </EmptyStatePage>
  );
}
