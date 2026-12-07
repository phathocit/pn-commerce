"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/features/auth/stores/auth.store";

export function AdminAuthGuard({ children }: { children: React.ReactNode }) {
  const { user, status } = useAuthStore();
  const router = useRouter();

  useEffect(() => {
    if (status === "anonymous" || status === "unavailable") {
      router.push("/dang-nhap?redirect=/admin");
    } else if (status === "authenticated" && user?.role !== "ADMIN") {
      // Not admin -> home
      alert("Bạn không có quyền truy cập trang quản trị!");
      router.push("/");
    }
  }, [status, user, router]);

  if (status === "loading") {
    return <div className="flex h-screen items-center justify-center">Đang kiểm tra quyền truy cập...</div>;
  }

  if (status === "authenticated" && user?.role === "ADMIN") {
    return <>{children}</>;
  }

  return null;
}
