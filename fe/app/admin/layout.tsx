"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import {
  Activity,
  ChevronRight,
  ClipboardList,
  FileText,
  List,
  LogOut,
  MessageCircle,
  Package,
  ShoppingBag,
  Settings2,
  Store,
  Truck,
  Boxes,
  Users,
  ClipboardClock,
  Star,
  BadgePercent,
  Computer,
  Moon,
  Sun,
} from "lucide-react";
import { AdminAuthGuard } from "./components/admin-auth-guard";
import { authSessionController } from "@/features/auth/services/auth-session.controller";
import { AdminNotificationBell } from "./components/admin-notification-bell";
import { AdminHeaderClock } from "./components/admin-header-clock";
import { PntechWordmark } from "@/components/shared/pntech-wordmark";

const adminLinks = [
  { href: "/admin/dashboard", label: "Bảng điều khiển", icon: Activity, iconTone: "bg-sky-100 text-sky-700" },
  { href: "/admin/catalog", label: "Danh mục & phân loại", icon: List, iconTone: "bg-orange-100 text-orange-700" },
  { href: "/admin/content", label: "Bài viết & phân loại", icon: FileText, iconTone: "bg-amber-100 text-amber-700" },
  { href: "/admin/products", label: "Sản phẩm", icon: Package, iconTone: "bg-blue-100 text-blue-700" },
  { href: "/admin/promotions", label: "Khuyến mãi", icon: BadgePercent, iconTone: "bg-rose-100 text-rose-700" },
  { href: "/admin/pc-builds", label: "Cấu hình PC", icon: Computer, iconTone: "bg-indigo-100 text-indigo-700" },
  { href: "/admin/product-reviews", label: "Đánh giá sản phẩm", icon: Star, iconTone: "bg-amber-100 text-amber-700" },
  { href: "/admin/orders", label: "Đơn hàng", icon: ShoppingBag, iconTone: "bg-emerald-100 text-emerald-700" },
  { href: "/admin/users", label: "Khách hàng & tài khoản", icon: Users, iconTone: "bg-fuchsia-100 text-fuchsia-700" },
  { href: "/admin/audit-logs", label: "Nhật ký hoạt động", icon: ClipboardClock, iconTone: "bg-teal-100 text-teal-700" },
  { href: "/admin/consultations", label: "Yêu cầu tư vấn", icon: ClipboardList, iconTone: "bg-cyan-100 text-cyan-700" },
  { href: "/admin/inventory", label: "Kho hàng", icon: Boxes, iconTone: "bg-lime-100 text-lime-700" },
  { href: "/admin/shipping", label: "Vận chuyển", icon: Truck, iconTone: "bg-sky-100 text-sky-700" },
  { href: "/admin/chat", label: "Hội thoại", icon: MessageCircle, iconTone: "bg-violet-100 text-violet-700" },
  { href: "/admin/settings", label: "Cấu hình hệ thống", icon: Settings2, iconTone: "bg-indigo-100 text-indigo-700" },
];

type BreadcrumbItem = { href?: string; label: string };

function getBreadcrumbs(pathname: string, searchParams: Pick<URLSearchParams, "get">): BreadcrumbItem[] {
  const home = { href: "/admin/dashboard", label: "Quản trị" };
  const section = (href: string, label: string, currentLabel?: string): BreadcrumbItem[] => [home, { href, label }, ...(currentLabel ? [{ label: currentLabel }] : [])];

  if (pathname === "/admin" || pathname === "/admin/dashboard") return [{ label: "Bảng điều khiển" }];
  if (pathname === "/admin/catalog") {
    const tab = searchParams.get("tab");
    const active = tab === "brands" ? "Thương hiệu" : tab === "product-types" ? "Loại sản phẩm" : "Danh mục";
    return section("/admin/catalog", "Danh mục & phân loại", active);
  }
  if (pathname === "/admin/content") {
    const active = searchParams.get("tab") === "taxonomy" ? "Danh mục bài viết & tag" : "Bài viết";
    return section("/admin/content", "Nội dung", active);
  }
  if (pathname === "/admin/promotions") {
    const tab = searchParams.get("tab");
    const view = searchParams.get("view");
    const active = tab === "coupons" ? "Voucher" : view === "campaigns" ? "Đợt giảm giá" : "Giảm giá sản phẩm";
    return section("/admin/promotions", "Khuyến mãi", active);
  }
  if (pathname === "/admin/shipping") {
    const active = searchParams.get("view") === "reconciliation" ? "Đối soát vận chuyển" : "Danh sách vận đơn";
    return section("/admin/shipping", "Vận chuyển", active);
  }
  if (pathname === "/admin/products/new") return section("/admin/products", "Sản phẩm", "Tạo sản phẩm mới");
  if (pathname.startsWith("/admin/products/") && pathname.endsWith("/view")) return section("/admin/products", "Sản phẩm", "Chi tiết sản phẩm");
  if (/^\/admin\/products\/[^/]+$/.test(pathname)) return section("/admin/products", "Sản phẩm", "Chỉnh sửa sản phẩm");
  if (/^\/admin\/orders\/[^/]+$/.test(pathname)) return section("/admin/orders", "Đơn hàng", "Chi tiết đơn hàng");
  if (/^\/admin\/users\/customers\/[^/]+$/.test(pathname)) return section("/admin/users", "Khách hàng & tài khoản", "Chi tiết khách hàng");
  if (pathname === "/admin/posts/new") return section("/admin/content", "Nội dung", "Tạo bài viết");
  if (/^\/admin\/posts\/[^/]+$/.test(pathname)) return section("/admin/content", "Nội dung", "Chỉnh sửa bài viết");
  if (pathname === "/admin/post-categories") return section("/admin/content", "Nội dung", "Danh mục bài viết & tag");

  const route = adminLinks.find(({ href }) => pathname === href || pathname.startsWith(`${href}/`));
  if (route) return [home, { label: route.label }];
  if (pathname.startsWith("/admin/categories") || pathname.startsWith("/admin/brands") || pathname.startsWith("/admin/product-types")) return section("/admin/catalog", "Danh mục & phân loại");
  return [home, { label: "Trang quản trị" }];
}

function AdminBreadcrumb({ pathname }: { pathname: string }) {
  const breadcrumbs = getBreadcrumbs(pathname, useSearchParams());
  return <nav aria-label="Breadcrumb" className="min-w-0 max-w-[min(48vw,640px)] overflow-hidden"><ol className="flex min-w-0 items-center gap-1.5 text-xs sm:gap-2 sm:text-sm">{breadcrumbs.map((item, index) => <li key={`${item.href ?? item.label}-${index}`} className="flex min-w-0 items-center gap-1.5 sm:gap-2">{index > 0 && <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-300" />}{item.href && index < breadcrumbs.length - 1 ? <Link href={item.href} className="max-w-[180px] shrink truncate text-slate-500 transition hover:text-vnx-primary">{item.label}</Link> : <span aria-current="page" className={`max-w-[180px] truncate ${index === breadcrumbs.length - 1 ? "font-bold text-slate-900" : "text-slate-500"}`}>{item.label}</span>}</li>)}</ol></nav>;
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const currentPath = pathname.replace(/\/+$/, "") || "/";
  const router = useRouter();
  const [sidebarHovered, setSidebarHovered] = useState(false);
  const collapsed = !sidebarHovered;
  const [adminTheme, setAdminTheme] = useState<"light" | "dark">("light");
  const [adminThemeReady, setAdminThemeReady] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState(false);

  useEffect(() => {
    const storedTheme = window.localStorage.getItem("pntech-admin-theme");
    if (storedTheme === "dark" || storedTheme === "light") setAdminTheme(storedTheme);
    setAdminThemeReady(true);
  }, []);

  useEffect(() => {
    if (adminThemeReady) window.localStorage.setItem("pntech-admin-theme", adminTheme);
  }, [adminTheme, adminThemeReady]);

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    setLogoutError(false);
    const result = await authSessionController.logout();
    if (result === "success") {
      router.replace("/dang-nhap/");
      router.refresh();
      return;
    }
    setLogoutError(true);
    setLoggingOut(false);
  };

  return (
    <AdminAuthGuard>
      <div id="admin-shell" data-admin-theme={adminTheme} className="relative isolate flex h-screen w-full flex-col overflow-hidden bg-slate-50 text-slate-900">
        <header className="z-[200] flex h-16 shrink-0 items-center gap-3 border-b border-slate-200 bg-white px-4 shadow-sm sm:gap-5 sm:px-6">
          <Link href="/admin/dashboard" aria-label="PNTECH Admin" className="flex h-10 shrink-0 items-center border-l-[3px] border-[#a8e63b] pl-2">
            <PntechWordmark className="text-[27px] font-black leading-none tracking-[-0.065em] sm:text-[30px]" />
          </Link>
          <span aria-hidden="true" className="h-7 w-px shrink-0 bg-slate-200" />
          <Suspense fallback={<nav aria-label="Breadcrumb" className="min-w-0"><span className="text-sm font-bold text-slate-900">Quản trị</span></nav>}><AdminBreadcrumb pathname={currentPath} /></Suspense>
          <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              aria-label={adminTheme === "dark" ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối"}
              title={adminTheme === "dark" ? "Giao diện sáng" : "Giao diện tối"}
              onClick={() => setAdminTheme((current) => current === "dark" ? "light" : "dark")}
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-[4px] border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-vnx-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vnx-primary/40"
            >
              {adminTheme === "dark" ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
            </button>
            <AdminHeaderClock />
            <AdminNotificationBell />
          </div>
        </header>
        <div className="flex min-h-0 flex-1">
        <aside
          onPointerEnter={() => setSidebarHovered(true)}
          onPointerLeave={() => setSidebarHovered(false)}
          className={`relative z-20 flex h-full shrink-0 flex-col border-r border-slate-200 bg-white shadow-sm transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${collapsed ? "w-[76px]" : "w-64"}`}
        >
          <nav aria-label="Điều hướng quản trị" className="flex-1 overflow-y-auto py-2">
            <ul className="space-y-1 px-2 text-sm font-medium">
              {adminLinks.map(({ href, label, icon: Icon, iconTone }) => {
                const active = currentPath === href || currentPath.startsWith(`${href}/`) || (href === "/admin/content" && (currentPath.startsWith("/admin/posts") || currentPath.startsWith("/admin/post-categories")));
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      title={collapsed ? label : undefined}
                      aria-label={collapsed ? label : undefined}
                      aria-current={active ? "page" : undefined}
                      className={`flex min-h-10 items-center rounded-[2px] py-2 transition-colors duration-200 ${active ? "bg-blue-50 text-vnx-primary" : "text-slate-600 hover:bg-slate-50 hover:text-vnx-primary"}`}
                    >
                      <span className="flex w-[48px] shrink-0 justify-center"><span className={`flex h-7 w-7 items-center justify-center rounded-lg ring-1 ring-black/5 ${iconTone}`}><Icon className="h-4 w-4" /></span></span>
                      <span className={`min-w-0 overflow-hidden whitespace-nowrap transition-[max-width,opacity,padding] duration-200 ease-in-out ${collapsed ? "max-w-0 px-0 opacity-0" : "max-w-[168px] px-3 opacity-100 delay-75"}`}>{label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className={`shrink-0 space-y-1 border-t border-slate-200 p-2 ${collapsed ? "items-center" : ""}`}>
            <Link
              href="/"
              title={collapsed ? "Về trang bán hàng" : undefined}
              aria-label={collapsed ? "Về trang bán hàng" : undefined}
              className="flex min-h-10 items-center rounded-[2px] py-2 text-sm font-medium text-slate-600 transition-colors duration-200 hover:bg-slate-50 hover:text-vnx-primary"
            >
              <span className="flex w-[48px] shrink-0 justify-center"><Store className="h-4 w-4" /></span>
              <span className={`min-w-0 overflow-hidden whitespace-nowrap transition-[max-width,opacity,padding] duration-200 ease-in-out ${collapsed ? "max-w-0 px-0 opacity-0" : "max-w-[168px] px-3 opacity-100 delay-75"}`}>Về trang bán hàng</span>
            </Link>
            <button
              type="button"
              onClick={() => void handleLogout()}
              disabled={loggingOut}
              title={collapsed ? "Đăng xuất" : undefined}
              aria-label="Đăng xuất"
              className="flex min-h-10 w-full cursor-pointer items-center rounded-[2px] py-2 text-left text-sm font-semibold text-red-600 transition-colors duration-200 hover:bg-red-50 disabled:cursor-wait disabled:opacity-60"
            >
              <span className="flex w-[48px] shrink-0 justify-center"><LogOut className="h-4 w-4" /></span>
              <span className={`min-w-0 overflow-hidden whitespace-nowrap transition-[max-width,opacity,padding] duration-200 ease-in-out ${collapsed ? "max-w-0 px-0 opacity-0" : "max-w-[168px] px-3 opacity-100 delay-75"}`}>{loggingOut ? "Đang đăng xuất…" : "Đăng xuất"}</span>
            </button>
            {logoutError && !collapsed && (
              <p role="alert" className="px-3 pt-1 text-xs text-red-600">Không thể đăng xuất lúc này. Hãy thử lại.</p>
            )}
          </div>
        </aside>

        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <div className="flex min-h-0 flex-1 overflow-x-hidden overflow-y-auto p-6">{children}</div>
        </main>
        </div>
      </div>
    </AdminAuthGuard>
  );
}
